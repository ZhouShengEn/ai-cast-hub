/**
 * 磁力链接解析 / 元数据缓存校验 单元测试
 */

const crypto = require('crypto')
const magnet = require('../../modules/magnet-tool/magnet')
const metadata = require('../../modules/magnet-tool/metadata')

describe('magnet 工具纯函数', () => {
  test('解析 40 位十六进制 infoHash（大小写兼容并归一化为小写）', () => {
    const parsed = magnet.parseMagnet('magnet:?xt=urn:btih:22AB29DBB126BF403048F78F43C5D61D9C183B0F')
    expect(parsed.error).toBeUndefined()
    expect(parsed.infoHash).toBe('22ab29dbb126bf403048f78f43c5d61d9c183b0f')
    expect(parsed.magnet).toContain('xt=urn:btih:22ab29dbb126bf403048f78f43c5d61d9c183b0f')
    expect(parsed.displayName).toBe('22ab29dbb126')
  })

  test('解析 Base32 infoHash 并转换回 40 位十六进制', () => {
    const hex = '08ada5a7a6183aae1e09d831df6748d566095a10'
    // 40 位十六进制 → 32 位 Base32
    let bits = ''
    for (let i = 0; i < hex.length; i++) {
      bits += parseInt(hex[i], 16).toString(2).padStart(4, '0')
    }
    let base32 = ''
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
    for (let i = 0; i < bits.length; i += 5) {
      base32 += alphabet[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
    }
    expect(base32).toHaveLength(32)
    const parsed = magnet.parseMagnet(`magnet:?xt=urn:btih:${base32}`)
    expect(parsed.error).toBeUndefined()
    expect(parsed.infoHash).toBe(hex)
  })

  test('默认补充的 Tracker 覆盖 HTTP(S) / UDP / WSS，并与链接自带 Tracker 去重', () => {
    const parsed = magnet.parseMagnet(
      'magnet:?xt=urn:btih:08ADA5A7A6183AAE1E09D831DF6748D566095A10&dn=Sintel&tr=https%3A%2F%2Ftracker.opentrackr.org%3A443%2Fannounce'
    )
    expect(parsed.error).toBeUndefined()
    expect(parsed.name).toBe('Sintel')
    expect(parsed.trackers.length).toBe(magnet.DEFAULT_TRACKERS.length)
    expect(parsed.trackers.some((t) => t.startsWith('https://'))).toBe(true)
    expect(parsed.trackers.some((t) => t.startsWith('http://'))).toBe(true)
    expect(parsed.trackers.some((t) => t.startsWith('udp://'))).toBe(true)
    expect(parsed.trackers.some((t) => t.startsWith('wss://'))).toBe(true)
    // 用户链接自带的 Tracker 在前且不重复
    expect(parsed.trackers[0]).toBe('https://tracker.opentrackr.org:443/announce')
    expect(new Set(parsed.trackers).size).toBe(parsed.trackers.length)
    expect(parsed.magnet).toContain('tr=https%3A%2F%2Ftracker.opentrackr.org%3A443%2Fannounce')
    expect(parsed.magnet).toContain('dn=Sintel')
  })

  test('非法磁力链接返回可读错误', () => {
    expect(magnet.parseMagnet('').error).toBe('请输入磁力链接')
    expect(magnet.parseMagnet('http://example.com').error).toContain('magnet:?')
    expect(magnet.parseMagnet('magnet:?xt=urn:btih:1234').error).toContain('xt=urn:btih')
    expect(magnet.parseMagnet('magnet:?xt=urn:sha1:abcdef').error).toContain('xt=urn:btih')
  })

  test('从文本中提取磁力链接 & 文件类型推断', () => {
    const text = '看看这个 magnet:?xt=urn:btih:22AB29DBB126BF403048F78F43C5D61D9C183B0F 挺好'
    expect(magnet.extractMagnetFromText(text)).toBe(
      'magnet:?xt=urn:btih:22AB29DBB126BF403048F78F43C5D61D9C183B0F'
    )
    expect(magnet.extractMagnetFromText('没有链接')).toBeNull()
    expect(magnet.getFileKind('电影.mkv')).toMatchObject({ mime: 'video/x-matroska', isVideo: false })
    expect(magnet.getFileKind('电影.mp4')).toMatchObject({ mime: 'video/mp4', isVideo: true })
    expect(magnet.getFileKind('字幕.srt')).toMatchObject({ mime: 'text/plain; charset=utf-8', isVideo: false })
    expect(magnet.getFileKind('歌曲.mp3')).toMatchObject({ isAudio: true })
  })
})

describe('metadata 元数据缓存校验', () => {
  test('cacheUrls 优先 .net 并兼容 .org 备用', () => {
    const urls = metadata.cacheUrls('08ADA5A7A6183AAE1E09D831DF6748D566095A10')
    expect(urls).toEqual([
      'https://itorrents.net/torrent/08ADA5A7A6183AAE1E09D831DF6748D566095A10.torrent',
      'https://itorrents.org/torrent/08ADA5A7A6183AAE1E09D831DF6748D566095A10.torrent',
    ])
  })

  test('extractInfoDictBuffer / verifyTorrentInfoHash 严格校验 info 字典 SHA-1', () => {
    const info = Buffer.from('d6:lengthi12e4:name8:test.txt12:piece lengthi16384e6:pieces20:01234567890123456789e')
    const infoHash = crypto.createHash('sha1').update(info).digest('hex')
    const announce = Buffer.from('http://tracker.example/announce')
    const torrent = Buffer.concat([
      Buffer.from('d8:announce' + announce.length + ':'),
      announce,
      Buffer.from('4:info'),
      info,
      Buffer.from('e'),
    ])
    const extracted = metadata.extractInfoDictBuffer(torrent)
    expect(extracted && extracted.equals(info)).toBe(true)
    expect(metadata.verifyTorrentInfoHash(torrent, infoHash)).toBe(true)
    expect(metadata.verifyTorrentInfoHash(torrent, 'f'.repeat(40))).toBe(false)
    expect(metadata.verifyTorrentInfoHash(Buffer.from('not bencode'), infoHash)).toBe(false)
  })

  test('fetchTorrentFromCache 对非法 infoHash 直接返回 null', async () => {
    await expect(metadata.fetchTorrentFromCache('bad')).resolves.toBeNull()
    await expect(metadata.fetchTorrentFromCache('')).resolves.toBeNull()
  })
})
