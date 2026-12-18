import { ref, shallowRef } from 'vue'

/**
 * WebRTC 封装 Composable（多实例模式）
 *
 * 每个 namespace（如 'cast', 'message'）拥有独立的 RTCPeerConnection，
 * 避免投屏和消息传输因共享 PC 而互相干扰。
 *
 * @param {string} namespace - 实例标识（默认 'default'）
 * @param {object} [config] - RTCPeerConnection 初始配置
 */
export function useWebRTC(namespace = 'default', config = {}) {
  if (!_instances.has(namespace)) {
    _instances.set(namespace, _createInstance(namespace, config))
  }
  return _instances.get(namespace).api
}

// ---- 模块级实例存储 ----
const _instances = new Map()
const DEFAULT_STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]

function _createInstance(ns, config) {
  const state = {
    pc: null,
    iceServers: [...DEFAULT_STUN],
    // ICE 配置拉取 Promise：ensurePC 创建前若仍在拉取则等待，避免用默认 STUN 建连（P1-13）
    iceServersReady: null,
    // 正在创建 PC 的 Promise（并发 ensurePC 复用同一连接，避免创建多个 PC 泄漏）
    pcPromise: null,
    connectionState: ref('new'),
    remoteStream: shallowRef(null),
    // 手动兜底流：当远端 ontrack 未关联 MediaStream（event.streams 为空）时，
    // 用此流汇集各轨道，避免 remoteStream 始终为空导致接收端画面黑屏
    manualStream: null,
    dataChannel: shallowRef(null),
    iceCandidateCallbacks: new Set(),
    trackCallbacks: new Set(),
    dataChannelCallbacks: new Set(),
    connectionStateCallbacks: new Set(),
  }

  const log = (...args) => console.log(`[WebRTC:${ns}]`, ...args)
  const warn = (...args) => console.warn(`[WebRTC:${ns}]`, ...args)

  /** 初始化 RTCPeerConnection（并发安全：同一时刻只创建一个 PC） */
  async function ensurePC() {
    if (state.pc) return state.pc
    if (state.pcPromise) return state.pcPromise

    state.pcPromise = (async () => {
      // 若 ICE 配置仍在拉取，等待其完成再建 PC，否则会用默认 STUN 建连，
      // 对称 NAT 下缺 TURN 将导致 WebRTC 连接失败（P1-13）
      if (state.iceServersReady) {
        try { await state.iceServersReady } catch (_) {}
      }
      if (state.pc) return state.pc

      const mergedConfig = {
        iceServers: state.iceServers,
        ...config,
      }
      state.pc = new RTCPeerConnection(mergedConfig)
      log('创建 RTCPeerConnection, ICE servers:', state.iceServers.length)
      bindPcEvents()
      return state.pc
    })()
    try {
      return await state.pcPromise
    } finally {
      state.pcPromise = null
    }
  }

  /** 绑定 PC 事件（在 ensurePC 内部调用一次） */
  function bindPcEvents() {
    if (!state.pc || state.pc._wbBound) return
    state.pc._wbBound = true

    state.pc.onconnectionstatechange = () => {
      state.connectionState.value = state.pc.connectionState
      log('📡 连接状态变化:', state.pc.connectionState)
      state.connectionStateCallbacks.forEach((fn) => fn(state.pc.connectionState))
    }

    state.pc.oniceconnectionstatechange = () => {
      log('🧊 ICE连接状态:', state.pc.iceConnectionState)
    }

    state.pc.onicecandidate = (event) => {
      log('�冰 ICE candidate:', event.candidate ? `已生成 (${event.candidate.candidate?.substring(0, 50)}...)` : '完成(gathering done)');
      if (event.candidate) {
        state.iceCandidateCallbacks.forEach((fn) => fn(event.candidate))
      }
    }

    state.pc.ontrack = (event) => {
      log('🎬 收到track事件:', event.track?.kind, 'track id:', event.track?.id)
      log('    streams数量:', event.streams?.length)
      let stream = event.streams && event.streams[0]
      if (!stream) {
        // 部分实现/浏览器未把轨道关联到 MediaStream（event.streams 为空），
        // 手动建一个流并把轨道加进去，避免 remoteStream 始终为空 → 画面永久黑屏。
        // 视频轨与音频轨会各自触发 ontrack，复用同一手动流，最终汇聚到一条流里。
        if (!state.manualStream) state.manualStream = new MediaStream()
        stream = state.manualStream
        stream.addTrack(event.track)
        log('    event.streams 为空，已加入手动创建的 MediaStream')
      } else {
        log('    stream id:', stream.id)
      }
      state.remoteStream.value = stream
      state.trackCallbacks.forEach((fn) => fn(event))
    }

    state.pc.ondatachannel = (event) => {
      log('📡 收到远端DataChannel:', event.channel.label)
      state.dataChannel.value = event.channel
      state.dataChannelCallbacks.forEach((fn) => fn(event.channel))
    }

  }

  /** 设置 H.264 视频解码偏好 */
  function setH264Preference() {
    if (!state.pc) return
    try {
      const transceivers = state.pc.getTransceivers()
      if (!transceivers || transceivers.length === 0) {
        log('暂无 transceiver，跳过 H.264 偏好设置')
        return
      }
      transceivers.forEach((transceiver) => {
        if (transceiver.receiver?.track?.kind !== 'video') return
        const codecs = RTCRtpReceiver.getCapabilities?.('video')?.codecs || []
        if (codecs.length === 0) return
        const preferred = [
          ...codecs.filter(c =>
            c.mimeType.toLowerCase().includes('h264') || c.mimeType.toLowerCase().includes('h.264')
          ),
          ...codecs.filter(c =>
            !c.mimeType.toLowerCase().includes('h264') && !c.mimeType.toLowerCase().includes('h.264')
          ),
        ]
        if (preferred.length > 0) {
          transceiver.setCodecPreferences(preferred)
          log('H.264 解码偏好已设置')
        }
      })
    } catch (e) {
      warn('H.264 preference set failed:', e)
    }
  }

  /** 重置 PC（幂等；释放数据通道、远端媒体轨与手动兜底流） */
  function resetPC() {
    if (state.dataChannel.value) {
      try {
        state.dataChannel.value.onopen = null
        state.dataChannel.value.onclose = null
        state.dataChannel.value.onmessage = null
        state.dataChannel.value.onerror = null
        state.dataChannel.value.close()
      } catch (_) {}
      state.dataChannel.value = null
    }
    if (state.pc) {
      try {
        state.pc.onconnectionstatechange = null
        state.pc.oniceconnectionstatechange = null
        state.pc.onicecandidate = null
        state.pc.ontrack = null
        state.pc.ondatachannel = null
        state.pc.close()
      } catch (_) {}
      state.pc = null
    }
    // 释放远端轨道（避免远端 MediaStream 长期占用解码器/网络资源）
    const oldStream = state.remoteStream.value
    if (oldStream && typeof oldStream.getTracks === 'function') {
      try { oldStream.getTracks().forEach((t) => t.stop()) } catch (_) {}
    }
    if (state.manualStream) {
      try { state.manualStream.getTracks().forEach((t) => t.stop()) } catch (_) {}
      state.manualStream = null
    }
    state.remoteStream.value = null
    state.pcPromise = null
    state.connectionState.value = 'new'
    log('PC 已重置')
  }

  // ---- 公开的 API（闭包捕获 state） ----
  const api = {
    connectionState: state.connectionState,
    remoteStream: state.remoteStream,
    dataChannel: state.dataChannel,

    async createOffer(sdpCallback) {
      await ensurePC()
      const offer = await state.pc.createOffer()
      await state.pc.setLocalDescription(offer)
      if (sdpCallback) sdpCallback(state.pc.localDescription)
      return state.pc.localDescription
    },

    async handleOffer(sdp, sdpCallback) {
      await ensurePC()
      log('处理远端 Offer (SDP 长度:', sdp.length, ')')
      await state.pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
      setH264Preference()
      const answer = await state.pc.createAnswer()
      await state.pc.setLocalDescription(answer)
      log('已创建 Answer')
      if (sdpCallback) sdpCallback({ signalType: 'answer', sdp: answer.sdp })
      return state.pc.localDescription
    },

    async handleAnswer(sdp) {
      await ensurePC()
      if (!state.pc) {
        warn('handleAnswer: pc 不存在')
        return
      }
      log('处理远端 Answer (SDP 长度:', sdp.length, ')')
      await state.pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }))
    },

    async handleIceCandidate(candidate) {
      if (!state.pc) {
        warn('handleIceCandidate: pc 不存在')
        return
      }
      try {
        await state.pc.addIceCandidate(new RTCIceCandidate(candidate))
      } catch (err) {
        warn('ICE candidate add failed:', err)
      }
    },

    async createDataChannel(label) {
      await ensurePC()
      const channel = state.pc.createDataChannel(label)
      state.dataChannel.value = channel
      log('创建 DataChannel:', label)
      return channel
    },

    onIceCandidate(fn) { state.iceCandidateCallbacks.add(fn) },
    offIceCandidate(fn) { state.iceCandidateCallbacks.delete(fn) },
    onTrack(fn) { state.trackCallbacks.add(fn) },
    offTrack(fn) { state.trackCallbacks.delete(fn) },
    onDataChannel(fn) { state.dataChannelCallbacks.add(fn) },
    offDataChannel(fn) { state.dataChannelCallbacks.delete(fn) },
    onConnectionStateChange(fn) { state.connectionStateCallbacks.add(fn) },
    offConnectionStateChange(fn) { state.connectionStateCallbacks.delete(fn) },

    setIceServers(servers) {
      state.iceServers = servers || [...DEFAULT_STUN]
      log('ICE servers updated:', state.iceServers.length)
    },

    async fetchIceServers() {
      // 缓存 Promise：ensurePC 会等待其完成，避免用默认 STUN 建连（P1-13）
      state.iceServersReady = (async () => {
        try {
          const client = (await import('../api/client.js')).default
          // client 已配置 baseURL='/api/v1'，这里不能重复拼前缀，
          // 否则请求会变成 /api/v1/api/v1/webrtc/config 直接 404
          const data = await client.get('/webrtc/config')
          if (data?.iceServers) {
            state.iceServers = data.iceServers
            log('fetched ICE servers:', data.iceServers.length)
            return
          }
        } catch (e) {
          warn('获取 ICE 配置失败，使用默认 STUN:', e)
        }
        state.iceServers = [...DEFAULT_STUN]
      })()
      return state.iceServersReady
    },

    close() {
      resetPC()
    },
  }

  return { api }
}
