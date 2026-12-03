// Pure helpers cho cua so output (khong dung DOM).

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Hinh chu nhat letterbox (giu ti le nguon, can giua) trong khung dich. */
export function letterboxRect(srcW: number, srcH: number, dstW: number, dstH: number): Rect {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return { x: 0, y: 0, width: 0, height: 0 }
  const scale = Math.min(dstW / srcW, dstH / srcH)
  const width = srcW * scale
  const height = srcH * scale
  return { x: (dstW - width) / 2, y: (dstH - height) / 2, width, height }
}

/** Kich thuoc backing store (pixel that) cua canvas output: css size x devicePixelRatio, >= 1. */
export function outputBackingSize(cssW: number, cssH: number, dpr: number): { width: number; height: number } {
  const k = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const px = (v: number): number => (Number.isFinite(v) ? Math.max(1, Math.round(v * k)) : 1)
  return { width: px(cssW), height: px(cssH) }
}

/** Khong can backing store lon hon nguon (vd 1280x720 css o dpr 3 = 4K): giam ve vua du de copy re hon. */
export function capBackingSize(size: { width: number; height: number }, srcW: number, srcH: number): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) return size
  const f = Math.min(1, Math.max(srcW / size.width, srcH / size.height))
  if (f >= 1) return size
  return { width: Math.max(1, Math.round(size.width * f)), height: Math.max(1, Math.round(size.height * f)) }
}

/** Vung ve Program vao canvas output (letterbox, lam tron pixel de khong bi mo mep). Chua biet kich thuoc nguon -> lap day. */
export function mirrorDestRect(srcW: number, srcH: number, dstW: number, dstH: number): Rect {
  if (srcW <= 0 || srcH <= 0) return { x: 0, y: 0, width: dstW, height: dstH }
  const r = letterboxRect(srcW, srcH, dstW, dstH)
  const x = Math.round(r.x)
  const y = Math.round(r.y)
  return { x, y, width: Math.round(r.x + r.width) - x, height: Math.round(r.y + r.height) - y }
}

/** Features string cho window.open: vi tri/kich thuoc display + `display=<id>` (main doc id nay). */
export function buildOutputFeatures(displayId: number, b: Rect): string {
  return `popup=yes,display=${displayId},left=${Math.round(b.x)},top=${Math.round(b.y)},width=${Math.round(b.width)},height=${Math.round(b.height)}`
}

export function parseOutputFeatures(features: string): { display: number | null; bounds: Rect | null } {
  const map = new Map<string, string>()
  for (const part of features.split(',')) {
    const [k, v] = part.split('=')
    if (k && v !== undefined) map.set(k.trim(), v.trim())
  }
  const num = (k: string): number | null => {
    const v = map.get(k)
    return v !== undefined && /^-?\d+$/.test(v) ? Number(v) : null
  }
  const x = num('left')
  const y = num('top')
  const w = num('width')
  const h = num('height')
  return {
    display: num('display'),
    bounds: x !== null && y !== null && w !== null && h !== null ? { x, y, width: w, height: h } : null
  }
}

export const OUTPUT_CURSOR_IDLE_MS = 2000
export const OUTPUT_FRAME_NAME = 'mtmix-output'

/** CSS cho document con: nen den, video object-fit contain (letterbox), an con tro khi idle. */
export const OUTPUT_DOCUMENT_CSS =
  'html,body{margin:0;width:100%;height:100%;background:#000;overflow:hidden}' +
  'body{display:flex;align-items:center;justify-content:center}' +
  'video{width:100%;height:100%;object-fit:contain;background:#000;display:block;pointer-events:none}' +
  'canvas{width:100%;height:100%;background:#000;display:block;pointer-events:none}' +
  'body.idle{cursor:none}'

/**
 * Số lần chép Program sang cửa sổ Output mỗi giây. Compositor vẽ theo nhịp màn hình chính (60 Hz) nhưng nguồn
 * video là 30 fps: chép 60 lần thì một nửa là khung trùng, và màn hình 2 dạng không dây (spacedesk / skyPC)
 * phải nén 60 khung/giây nên rớt khung, giật. 30 = đúng nhịp nguồn và nhịp ghi / stream.
 */
export const OUTPUT_MIRROR_FPS = 30

/** Có chép khung này sang Output không (now, lastCopy: ms). Dung sai 2 ms để nhịp 60 Hz chép đều mỗi khung thứ hai. */
export function shouldMirror(now: number, lastCopy: number): boolean {
  return now - lastCopy >= 1000 / OUTPUT_MIRROR_FPS - 2
}
