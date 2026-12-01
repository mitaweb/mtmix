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
  'body.idle{cursor:none}'
