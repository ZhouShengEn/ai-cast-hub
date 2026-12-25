// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ChatMessage from '../../components/chat/ChatMessage.vue'

afterEach(() => {
  vi.useRealTimers()
})

describe('ChatMessage 流式光刻（真实 streaming prop 驱动）', () => {
  it('流式时输出 data-streaming=true / is-etching，结束短暂保留 is-etch-done 并自动清理', async () => {
    vi.useFakeTimers()
    const wrapper = mount(ChatMessage, {
      props: { role: 'assistant', content: '第一段**重点**', createdAt: '2026-01-01T00:00:00Z', streaming: true },
    })
    const bubble = wrapper.get('[data-msg-bubble]')
    expect(bubble.attributes('data-streaming')).toBe('true')
    expect(bubble.classes()).toContain('is-etching')
    expect(wrapper.get('[data-msg-row]').attributes('data-msg-role')).toBe('assistant')
    expect(wrapper.get('.stream-cursor').exists()).toBe(true)

    await wrapper.setProps({ streaming: false })
    await nextTick()
    expect(bubble.attributes('data-streaming')).toBe('false')
    expect(bubble.classes()).not.toContain('is-etching')
    expect(bubble.classes()).toContain('is-etch-done')

    vi.advanceTimersByTime(800)
    await nextTick()
    expect(bubble.classes()).not.toContain('is-etch-done')

    wrapper.unmount()
    vi.advanceTimersByTime(1000)
  })

  it('用户消息不触发光刻完成态；卸载时清理未到期定时器', async () => {
    vi.useFakeTimers()
    const wrapper = mount(ChatMessage, {
      props: { role: 'user', content: '你好', streaming: true },
    })
    expect(wrapper.find('[data-msg-bubble]').attributes('data-streaming')).toBe('true')
    await wrapper.setProps({ streaming: false })
    await nextTick()
    expect(wrapper.get('[data-msg-bubble]').classes()).not.toContain('is-etch-done')

    const ai = mount(ChatMessage, { props: { role: 'assistant', content: 'x', streaming: true } })
    await ai.setProps({ streaming: false })
    await nextTick()
    expect(ai.get('[data-msg-bubble]').classes()).toContain('is-etch-done')
    const before = vi.getTimerCount()
    ai.unmount()
    expect(vi.getTimerCount()).toBeLessThan(before)
    wrapper.unmount()
  })
})
