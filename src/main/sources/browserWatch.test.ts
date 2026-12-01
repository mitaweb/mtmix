import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDebouncer, shouldIgnoreChange } from './browserWatch'

describe('shouldIgnoreChange', () => {
  it('bỏ qua tệp tạm / swap / hệ thống / thư mục công cụ', () => {
    for (const f of [
      '.index.html.swp',
      '.index.html.swx',
      '4913',
      'index.html~',
      '~$index.html',
      'x.tmp',
      'a.TMP',
      '.#index.html',
      '#index.html#',
      'download.crdownload',
      'x.part',
      '.DS_Store',
      'Thumbs.db',
      'desktop.ini',
      'run.log',
      '.git/index',
      '.git\\HEAD',
      'node_modules/a/b.js',
      'sub\\node_modules\\x.js',
      'sub/~$x.css'
    ]) {
      expect(shouldIgnoreChange(f), f).toBe(true)
    }
  })
  it('giữ lại tệp tài nguyên thật (kể cả trong thư mục con)', () => {
    for (const f of ['index.html', 'css/style.css', 'img\\logo.png', 'fonts/a.woff2', 'data.json', 'app.js', 'my.tmpl.html', 'tmp/a.css']) {
      expect(shouldIgnoreChange(f), f).toBe(false)
    }
  })
  it('tên rỗng/null (Windows đôi khi không báo tên) được coi là thay đổi thật', () => {
    expect(shouldIgnoreChange(null)).toBe(false)
    expect(shouldIgnoreChange('')).toBe(false)
  })
})

describe('createDebouncer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('gộp nhiều sự kiện dồn dập thành một lần gọi sau khoảng lặng', () => {
    const fn = vi.fn()
    const d = createDebouncer(fn, 300)
    d.trigger()
    vi.advanceTimersByTime(200)
    d.trigger()
    vi.advanceTimersByTime(200)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('cancel huỷ lần gọi đang chờ; dùng lại được sau đó', () => {
    const fn = vi.fn()
    const d = createDebouncer(fn, 300)
    d.trigger()
    d.cancel()
    vi.advanceTimersByTime(1000)
    expect(fn).not.toHaveBeenCalled()
    d.trigger()
    vi.advanceTimersByTime(300)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
