import type { BrowserInput } from '../../shared/remoteInputs'

export const BROWSER_MIN_SIZE = 64
export const BROWSER_MAX_SIZE = 3840
export const BROWSER_MAX_FPS = 60
export const BROWSER_MAX_CSS = 100_000

/** CSS mặc định khi bật nền trong suốt (giống OBS Browser Source). */
export const BROWSER_TRANSPARENT_CSS = 'body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }'

export type UrlCheck = { ok: true; url: string } | { ok: false; error: string }

/** Chỉ cho http/https (không file:, javascript:, data:, chrome:...). */
export function validateBrowserUrl(raw: string): UrlCheck {
  const t = raw.trim()
  if (!t) return { ok: false, error: 'Chưa nhập địa chỉ trang web.' }
  let u: URL
  try {
    u = new URL(t)
  } catch {
    return { ok: false, error: 'Địa chỉ trang web không hợp lệ.' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, error: 'Chỉ hỗ trợ địa chỉ http:// hoặc https://.' }
  }
  return { ok: true, url: u.toString() }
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
