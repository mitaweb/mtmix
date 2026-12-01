import { win32 } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { BrowserInput } from '../../shared/remoteInputs'

export const BROWSER_MIN_SIZE = 64
export const BROWSER_MAX_SIZE = 3840
export const BROWSER_MAX_FPS = 60
export const BROWSER_MAX_CSS = 100_000

/** CSS mặc định khi bật nền trong suốt (giống OBS Browser Source). */
export const BROWSER_TRANSPARENT_CSS = 'body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }'

/** Tệp HTML cục bộ: `path` là đường dẫn Windows, `dir` là thư mục chứa nó (gốc của khoá điều hướng). */
export interface LocalTarget {
  path: string
  dir: string
}
export type UrlCheck = { ok: true; url: string; local?: LocalTarget } | { ok: false; error: string }

const HTML_EXT = /\.html?$/i
const NOT_HTML = 'Chỉ mở được tệp .html hoặc .htm.'
const NOT_ABSOLUTE = 'Đường dẫn tệp phải đầy đủ, ví dụ C:\\thư-mục\\trang.html.'

const stripQuotes = (s: string): string => s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')

function localTarget(fileUrl: URL): UrlCheck {
  let path: string
  try {
    path = fileURLToPath(fileUrl, { windows: true })
  } catch {
    return { ok: false, error: 'Địa chỉ tệp không hợp lệ.' }
  }
  if (!HTML_EXT.test(path)) return { ok: false, error: NOT_HTML }
  return { ok: true, url: fileUrl.toString(), local: { path, dir: win32.dirname(path) } }
}

/**
 * Chấp nhận http(s), URL file:/// và đường dẫn Windows (C:\…, "C:\…" có ngoặc kép, \\máy\chia-sẻ\…) tới tệp .html/.htm.
 * Đường dẫn được chuẩn hoá thành URL file:. Hàm thuần: việc tệp có tồn tại hay không do browserHost kiểm tra.
 */
export function validateBrowserUrl(raw: string): UrlCheck {
  const t = stripQuotes(raw.trim()).trim()
  if (!t) return { ok: false, error: 'Chưa nhập địa chỉ trang web.' }

  if (/^[a-zA-Z]:/.test(t) || t.startsWith('\\\\')) {
    if (!/^[a-zA-Z]:[\\/]/.test(t) && !/^\\\\[^\\/]+[\\/][^\\/]+/.test(t)) return { ok: false, error: NOT_ABSOLUTE }
    if (!HTML_EXT.test(t)) return { ok: false, error: NOT_HTML }
    return localTarget(pathToFileURL(t, { windows: true }))
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) {
    // Không có scheme: nhiều khả năng là đường dẫn tương đối / kiểu Unix.
    return HTML_EXT.test(t) || /^[./\\]/.test(t) ? { ok: false, error: NOT_ABSOLUTE } : { ok: false, error: 'Địa chỉ trang web không hợp lệ.' }
  }

  let u: URL
  try {
    u = new URL(t)
  } catch {
    return { ok: false, error: 'Địa chỉ trang web không hợp lệ.' }
  }
  if (u.protocol === 'file:') return localTarget(u)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, error: 'Chỉ hỗ trợ địa chỉ http://, https:// hoặc tệp .html cục bộ.' }
  }
  return { ok: true, url: u.toString() }
}

/**
 * Khoá điều hướng của trang: http(s) luôn được phép; file: chỉ khi nằm trong cây thư mục `rootDir` (thư mục của tệp
 * HTML đã chọn); mọi scheme khác (javascript:, data:, chrome:, about:…) bị chặn.
 */
export function isNavigationAllowed(url: string, rootDir: string | null): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol === 'http:' || u.protocol === 'https:') return true
  if (u.protocol !== 'file:' || !rootDir) return false
  let path: string
  try {
    path = fileURLToPath(u, { windows: true })
  } catch {
    return false
  }
  const rel = win32.relative(rootDir, path) // so sánh không phân biệt hoa thường
  return rel === '' || (rel !== '..' && !rel.startsWith('..\\') && !win32.isAbsolute(rel))
}

const clampInt = (v: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback

export function normalizeBrowserInput(c: BrowserInput): BrowserInput {
  return {
    ...c,
    width: clampInt(c.width, BROWSER_MIN_SIZE, BROWSER_MAX_SIZE, 1920),
    height: clampInt(c.height, BROWSER_MIN_SIZE, BROWSER_MAX_SIZE, 1080),
    fps: clampInt(c.fps, 1, BROWSER_MAX_FPS, 30),
    css: (c.css ?? '').slice(0, BROWSER_MAX_CSS)
  }
}

export function buildInjectedCss(c: Pick<BrowserInput, 'transparent' | 'css'>): string {
  const user = c.css.trim()
  return [c.transparent ? BROWSER_TRANSPARENT_CSS : '', user].filter(Boolean).join('\n')
}
