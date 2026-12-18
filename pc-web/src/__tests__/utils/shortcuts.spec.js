// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  SHORTCUT_DEFS,
  loadShortcuts,
  saveShortcut,
  resetShortcut,
  resetAllShortcuts,
  findShortcutConflict,
  isValidShortcut,
  normalizeEventCombo,
  matchShortcut,
  findShortcutForEvent,
  formatShortcut,
  setShortcutRecording,
  SHORTCUT_STORAGE_KEY,
} from '../../utils/shortcuts'

function keyEvent(code, key, mods = {}) {
  return {
    code,
    key,
    ctrlKey: !!mods.ctrl,
    altKey: !!mods.alt,
    shiftKey: !!mods.shift,
    metaKey: !!mods.meta,
    defaultPrevented: false,
    isComposing: false,
  }
}

describe('shortcuts 工具', () => {
  beforeEach(() => {
    localStorage.clear()
    setShortcutRecording(false)
    resetAllShortcuts()
  })

  it('包含 7 个功能页面且默认快捷键互不冲突', () => {
    expect(SHORTCUT_DEFS.map((d) => d.path)).toEqual([
      '/chat',
      '/message-archive',
      '/http-tool',
      '/tools/json',
      '/tools/text',
      '/tools/magnet',
      '/tools/timestamp',
    ])
    const defs = SHORTCUT_DEFS.map((d) => d.defaultShortcut)
    expect(new Set(defs).size).toBe(defs.length)
  })

  it('默认快捷键可加载', () => {
    const map = loadShortcuts()
    expect(map.chat).toBe('Ctrl+Alt+1')
    expect(map.messageArchive).toBe('Ctrl+Alt+2')
    expect(Object.keys(map)).toHaveLength(7)
  })

  it('事件组合规范化与匹配', () => {
    const combo = normalizeEventCombo(keyEvent('KeyK', 'k', { ctrl: true, alt: true, shift: true }))
    expect(combo).toBe('Ctrl+Alt+Shift+K')
    expect(normalizeEventCombo(keyEvent('ControlLeft', 'Control', { ctrl: true }))).toBeNull()
    expect(matchShortcut('Ctrl+Alt+1', keyEvent('Digit1', '1', { ctrl: true, alt: true }))).toBe(true)
    expect(matchShortcut('Ctrl+Alt+1', keyEvent('Digit1', '1', { ctrl: true }))).toBe(false)
    expect(matchShortcut('F2', keyEvent('F2', 'F2'))).toBe(true)
  })

  it('合法性校验', () => {
    expect(isValidShortcut('Ctrl+Alt+1')).toBe(true)
    expect(isValidShortcut('Alt+Shift+K')).toBe(true)
    expect(isValidShortcut('F2')).toBe(true)
    expect(isValidShortcut('K')).toBe(false)
    expect(isValidShortcut('Shift+K')).toBe(false)
    expect(isValidShortcut('Ctrl+Esc')).toBe(false)
    expect(isValidShortcut('Ctrl')).toBe(false)
  })

  it('修改快捷键并持久化', () => {
    const res = saveShortcut('chat', 'Alt+Shift+K')
    expect(res.ok).toBe(true)
    expect(res.combo).toBe('Alt+Shift+K')
    expect(loadShortcuts().chat).toBe('Alt+Shift+K')
    expect(JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY)).chat).toBe('Alt+Shift+K')
  })

  it('冲突时拒绝保存并返回占用功能', () => {
    const conflict = findShortcutConflict('Ctrl+Alt+2', 'chat')
    expect(conflict?.id).toBe('messageArchive')
    const res = saveShortcut('chat', 'Ctrl+Alt+2')
    expect(res.ok).toBe(false)
    expect(res.reason).toBe('conflict')
    expect(res.conflict.id).toBe('messageArchive')
    expect(res.message).toContain('消息留存')
    // 原值不变
    expect(loadShortcuts().chat).toContain('Ctrl+Alt+1')
  })

  it('非法快捷键拒绝保存', () => {
    const res = saveShortcut('chat', 'K')
    expect(res.ok).toBe(false)
    expect(res.reason).toBe('invalid')
  })

  it('重置单个与全部快捷键', () => {
    saveShortcut('chat', 'Alt+Shift+K')
    expect(resetShortcut('chat')).toBe('Ctrl+Alt+1')
    expect(loadShortcuts().chat).toBe('Ctrl+Alt+1')

    saveShortcut('textTool', 'Alt+Shift+T')
    resetAllShortcuts()
    expect(loadShortcuts().textTool).toBe('Ctrl+Alt+5')
  })

  it('按键事件可匹配到功能，录制期间禁用', () => {
    const ev = keyEvent('Digit3', '3', { ctrl: true, alt: true })
    expect(findShortcutForEvent(ev)?.path).toBe('/http-tool')
    setShortcutRecording(true)
    expect(findShortcutForEvent(ev)).toBeNull()
    setShortcutRecording(false)
    expect(findShortcutForEvent(ev)?.path).toBe('/http-tool')
  })

  it('格式化为展示文本', () => {
    expect(formatShortcut('Ctrl+Alt+1')).toBe('Ctrl + Alt + 1')
  })

  it('损坏的本地存储回退默认值', () => {
    localStorage.setItem(SHORTCUT_STORAGE_KEY, '{bad json')
    expect(loadShortcuts().chat).toBe('Ctrl+Alt+1')
  })
})
