import { describe, expect, it } from 'vitest'
import { isNavigationAllowed, validateBrowserUrl } from './browserConfig'

describe('validateBrowserUrl: tệp HTML cục bộ', () => {
  it('đường dẫn Windows thường → URL file:', () => {
    expect(validateBrowserUrl('C:\\gfx\\score.html')).toEqual({
      ok: true,
      url: 'file:///C:/gfx/score.html',
      local: { path: 'C:\\gfx\\score.html', dir: 'C:\\gfx' }
    })
  })
  it('bỏ dấu ngoặc kép (Copy as path), giữ khoảng trắng và mã hoá ký tự đặc biệt', () => {
    expect(validateBrowserUrl('  "C:\\My Graphics\\a#1 b.HTM"  ')).toMatchObject({
      ok: true,
      url: 'file:///C:/My%20Graphics/a%231%20b.HTM',
      local: { path: 'C:\\My Graphics\\a#1 b.HTM', dir: 'C:\\My Graphics' }
    })
  })
  it('đường dẫn dùng dấu / và UNC', () => {
    expect(validateBrowserUrl('C:/gfx/x.html')).toMatchObject({ ok: true, url: 'file:///C:/gfx/x.html' })
    expect(validateBrowserUrl('\\\\srv\\share\\dir\\x.html')).toMatchObject({
      ok: true,
      url: 'file://srv/share/dir/x.html',
      local: { path: '\\\\srv\\share\\dir\\x.html', dir: '\\\\srv\\share\\dir' }
    })
  })
  it('nhận URL file:/// (kể cả query/hash) và suy ra đường dẫn', () => {
    expect(validateBrowserUrl('file:///C:/gfx/score.html?team=A#top')).toMatchObject({
      ok: true,
      url: 'file:///C:/gfx/score.html?team=A#top',
      local: { path: 'C:\\gfx\\score.html', dir: 'C:\\gfx' }
    })
    expect(validateBrowserUrl('file://srv/share/x.htm')).toMatchObject({ ok: true, local: { path: '\\\\srv\\share\\x.htm' } })
  })
  it('chỉ .html/.htm (không phân biệt hoa thường)', () => {
    expect(validateBrowserUrl('C:\\x\\a.HtMl').ok).toBe(true)
    for (const u of ['C:\\x\\a.txt', 'C:\\x\\a', 'file:///C:/x/a.js', 'C:\\x\\a.html.exe', 'file:///C:/x/']) {
      expect(validateBrowserUrl(u), u).toEqual({ ok: false, error: expect.stringContaining('.html') })
    }
  })
  it('đường dẫn tương đối hoặc ổ đĩa không đầy đủ bị từ chối với lỗi rõ ràng', () => {
    for (const u of ['x.html', '.\\x.html', '..\\x.html', 'C:x.html', '/x/y.html']) {
      expect(validateBrowserUrl(u), u).toEqual({ ok: false, error: expect.any(String) })
    }
    expect(validateBrowserUrl('C:x.html')).toMatchObject({ error: expect.stringContaining('đầy đủ') })
  })
  it('URL file: có dấu gạch chéo mã hoá bị từ chối; http(s) không có local', () => {
    expect(validateBrowserUrl('file:///C:/a%5Cb.html').ok).toBe(false)
    expect(validateBrowserUrl('https://example.com/')).not.toHaveProperty('local')
  })
})

describe('isNavigationAllowed', () => {
  const root = 'C:\\gfx'
  it('http(s) luôn được phép', () => {
    expect(isNavigationAllowed('https://example.com/x', null)).toBe(true)
    expect(isNavigationAllowed('http://localhost:3000', root)).toBe(true)
  })
  it('file: trong cây thư mục gốc (không phân biệt hoa thường, kể cả thư mục con)', () => {
    expect(isNavigationAllowed('file:///C:/gfx/b.html', root)).toBe(true)
    expect(isNavigationAllowed('file:///c:/GFX/sub/dir/b.html?x=1#y', root)).toBe(true)
    expect(isNavigationAllowed('file:///C:/gfx/', root)).toBe(true)
  })
  it('file: ngoài cây, thư mục anh em trùng tiền tố, ổ khác, ".." đều bị chặn', () => {
    for (const u of [
      'file:///C:/other/b.html',
      'file:///C:/gfx2/b.html',
      'file:///D:/gfx/b.html',
      'file:///C:/gfx/../secret.html',
      'file:///C:/gfx/%2e%2e/x.html',
      'file:///C:/gfx/a%5Cb.html',
      'file://srv/gfx/b.html'
    ]) {
      expect(isNavigationAllowed(u, root), u).toBe(false)
    }
  })
  it('file: bị chặn khi không có thư mục gốc (input http); scheme khác bị chặn', () => {
    expect(isNavigationAllowed('file:///C:/gfx/b.html', null)).toBe(false)
    for (const u of ['javascript:alert(1)', 'data:text/html,x', 'chrome://gpu', 'about:blank', 'ftp://x', 'blob:http://a/b', 'not a url']) {
      expect(isNavigationAllowed(u, root), u).toBe(false)
    }
  })
  it('thư mục gốc UNC', () => {
    expect(isNavigationAllowed('file://srv/share/d/b.html', '\\\\srv\\share\\d')).toBe(true)
    expect(isNavigationAllowed('file://srv/share/e/b.html', '\\\\srv\\share\\d')).toBe(false)
  })
})
