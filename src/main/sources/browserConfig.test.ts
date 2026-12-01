import { describe, expect, it } from 'vitest'
import { defaultBrowserInput } from '../../shared/remoteInputs'
import { BROWSER_TRANSPARENT_CSS, buildInjectedCss, normalizeBrowserInput, validateBrowserUrl } from './browserConfig'

describe('validateBrowserUrl', () => {
  it('chấp nhận http/https', () => {
    expect(validateBrowserUrl('https://example.com/a?b=1')).toEqual({ ok: true, url: 'https://example.com/a?b=1' })
    expect(validateBrowserUrl('  http://localhost:3000  ')).toEqual({ ok: true, url: 'http://localhost:3000/' })
  })
  it('từ chối scheme khác, rỗng, URL hỏng', () => {
    for (const u of ['', 'file:///c:/x.html', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://x', 'not a url', 'chrome://gpu']) {
      expect(validateBrowserUrl(u).ok).toBe(false)
    }
  })
})

describe('normalizeBrowserInput', () => {
  it('kẹp kích thước, fps về khoảng hợp lệ và làm tròn', () => {
    const c = normalizeBrowserInput({ ...defaultBrowserInput('b'), width: 99999, height: 3, fps: 500 })
    expect(c).toMatchObject({ width: 3840, height: 64, fps: 60 })
    expect(normalizeBrowserInput({ ...defaultBrowserInput('b'), width: 1280.6, height: 720, fps: 0 })).toMatchObject({ width: 1281, fps: 1 })
  })
  it('giá trị không phải số dùng mặc định', () => {
    expect(normalizeBrowserInput({ ...defaultBrowserInput('b'), width: Number.NaN, fps: Number.NaN })).toMatchObject({ width: 1920, fps: 30 })
  })
})

describe('buildInjectedCss', () => {
  it('nền trong suốt thêm CSS mặc định, CSS của người dùng đứng sau để ghi đè', () => {
    const css = buildInjectedCss({ transparent: true, css: 'h1{color:red}' })
    expect(css.startsWith(BROWSER_TRANSPARENT_CSS)).toBe(true)
    expect(css.endsWith('h1{color:red}')).toBe(true)
  })
  it('không trong suốt: chỉ CSS người dùng', () => {
    expect(buildInjectedCss({ transparent: false, css: 'a{b:c}' })).toBe('a{b:c}')
    expect(buildInjectedCss({ transparent: false, css: '  ' })).toBe('')
  })
})
