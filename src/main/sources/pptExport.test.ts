import { describe, expect, it } from 'vitest'
import { buildPptScript, mapPptError, NO_POWERPOINT_MESSAGE, parsePptOutput, pptCacheKey, sortSlideFiles } from './pptExport'

describe('pptCacheKey', () => {
  it('ổn định với cùng đầu vào, khác khi đổi mtime/size/path', () => {
    const a = pptCacheKey('C:\\a.pptx', 1000, 50)
    expect(a).toBe(pptCacheKey('C:\\a.pptx', 1000, 50))
    expect(a).not.toBe(pptCacheKey('C:\\a.pptx', 1001, 50))
    expect(a).not.toBe(pptCacheKey('C:\\a.pptx', 1000, 51))
    expect(a).not.toBe(pptCacheKey('C:\\b.pptx', 1000, 50))
    expect(a).toMatch(/^[0-9a-f]{16}$/)
  })
  it('không phân biệt hoa/thường đường dẫn Windows', () => {
    expect(pptCacheKey('C:\\A.PPTX', 1, 1)).toBe(pptCacheKey('c:\\a.pptx', 1, 1))
  })
})

describe('sortSlideFiles', () => {
  it('sắp theo số, bỏ file không phải PNG', () => {
    expect(sortSlideFiles(['Slide10.PNG', 'Slide2.PNG', 'Slide1.PNG', 'notes.txt', 'Thumbs.db'])).toEqual(['Slide1.PNG', 'Slide2.PNG', 'Slide10.PNG'])
    expect(sortSlideFiles(['Trang 3.PNG', 'Trang 1.PNG'])).toEqual(['Trang 1.PNG', 'Trang 3.PNG'])
  })
})

describe('parsePptOutput / mapPptError', () => {
  it('đọc JSON ở dòng cuối', () => {
    expect(parsePptOutput('noise\n{"ok":true,"count":12}\n')).toEqual({ ok: true, count: 12 })
  })
  it('thiếu JSON → lỗi', () => {
    expect(parsePptOutput('').ok).toBe(false)
  })
  it('PowerPoint chưa cài → thông báo tiếng Việt gợi ý xuất ảnh + input Hình ảnh', () => {
    const m = mapPptError('Retrieving the COM class factory for component with CLSID {91493441-5A91-11CF-8700-00AA0060263B} failed due to the following error: 80040154 Class not registered')
    expect(m).toBe(NO_POWERPOINT_MESSAGE)
    expect(NO_POWERPOINT_MESSAGE).toMatch(/Hình ảnh/)
    expect(NO_POWERPOINT_MESSAGE).toMatch(/PowerPoint/)
  })
  it('file có mật khẩu / lỗi khác', () => {
    expect(mapPptError('The file is password protected')).toMatch(/mật khẩu/)
    expect(mapPptError('foo')).toMatch(/foo/)
  })
})

describe('buildPptScript', () => {
  const s = buildPptScript()
  it('dùng COM PowerPoint.Application, mở chỉ đọc không cửa sổ, xuất PNG 1920x1080', () => {
    expect(s).toContain('PowerPoint.Application')
    expect(s).toContain('Presentations.Open($Path, -1, 0, 0)')
    expect(s).toContain('.Export($OutDir, "PNG", 1920, 1080)')
  })
  it('nhận Path/OutDir qua tham số, không nội suy chuỗi', () => {
    expect(s).toMatch(/param\(/)
    expect(s).not.toContain('C:\\')
  })
  it('luôn đóng presentation và thoát PowerPoint', () => {
    expect(s).toContain('.Close()')
    expect(s).toContain('.Quit()')
  })
})
