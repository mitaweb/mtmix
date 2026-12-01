import { describe, expect, it } from 'vitest'
import { browserAutoReload, isLocalFileUrl } from './remoteInputs'

describe('isLocalFileUrl', () => {
  it('nhận file:, ổ đĩa, UNC, có/không ngoặc kép', () => {
    for (const u of ['file:///C:/a.html', 'C:\\a\\b.html', 'c:/a/b.html', '"C:\\a b\\x.html"', '\\\\srv\\share\\x.html', '  FILE://srv/x.htm']) {
      expect(isLocalFileUrl(u), u).toBe(true)
    }
  })
  it('không nhận http(s) hay chuỗi khác', () => {
    for (const u of ['https://example.com', 'http://localhost:3000/a.html', '', 'x.html', 'C:x.html']) {
      expect(isLocalFileUrl(u), u).toBe(false)
    }
  })
})

describe('browserAutoReload', () => {
  it('mặc định bật cho tệp cục bộ, tắt khi autoReload=false, luôn tắt cho http', () => {
    expect(browserAutoReload({ url: 'C:\\a.html' })).toBe(true)
    expect(browserAutoReload({ url: 'C:\\a.html', autoReload: false })).toBe(false)
    expect(browserAutoReload({ url: 'https://a.com', autoReload: true })).toBe(false)
  })
})
