import { describe, it, expect } from 'vitest'
import { getFileTypeInfo, isImageFile, getExtension } from '../../utils/fileType'

describe('fileType 工具', () => {
  it('提取扩展名', () => {
    expect(getExtension('a/b/report.PDF')).toBe('pdf')
    expect(getExtension('无扩展名')).toBe('')
    expect(getExtension('.gitignore')).toBe('')
  })

  it('按后缀返回差异化类型与图标徽标', () => {
    expect(getFileTypeInfo('合同.pdf').badge).toBe('PDF')
    expect(getFileTypeInfo('报告.docx').badge).toBe('DOC')
    expect(getFileTypeInfo('数据.xlsx').badge).toBe('XLS')
    expect(getFileTypeInfo('演示.pptx').badge).toBe('PPT')
    expect(getFileTypeInfo('打包.zip').badge).toBe('ZIP')
    expect(getFileTypeInfo('index.vue').badge).toBe('VUE')
    expect(getFileTypeInfo('notes.md').badge).toBe('MD')
    expect(getFileTypeInfo('data.json').key).toBe('json')
    expect(getFileTypeInfo('movie.mp4').key).toBe('video')
    expect(getFileTypeInfo('song.mp3').key).toBe('audio')
    expect(getFileTypeInfo('unknown.xyz').badge).toBe('FILE')
  })

  it('无扩展名时按 MIME 兜底', () => {
    expect(getFileTypeInfo('blob', 'image/png').key).toBe('image')
    expect(getFileTypeInfo('blob', 'application/pdf').badge).toBe('PDF')
    expect(getFileTypeInfo('blob', 'video/mp4').key).toBe('video')
  })

  it('图片判断覆盖扩展名与 MIME', () => {
    expect(isImageFile('a.PNG', '')).toBe(true)
    expect(isImageFile('图片', 'image/jpeg')).toBe(true)
    expect(isImageFile('a.pdf', 'application/pdf')).toBe(false)
  })
})
