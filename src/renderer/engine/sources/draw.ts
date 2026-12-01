import type { Rect } from './types'

/** Khung nhỏ nhất chứa vừa (contain) nguồn srcW×srcH trong rect, giữ tỉ lệ, căn giữa. */
export function fitContain(srcW: number, srcH: number, rect: Rect): Rect {
  if (srcW <= 0 || srcH <= 0) return rect
  const scale = Math.min(rect.w / srcW, rect.h / srcH)
  const w = srcW * scale
  const h = srcH * scale
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h }
}

export const FONT_FAMILY = '"Be Vietnam Pro", system-ui, sans-serif'

/** Vẽ thông báo (đang tải / lỗi) trên nền tối. */
export function drawMessage(ctx: CanvasRenderingContext2D, rect: Rect, text: string, alpha: number, tone: 'info' | 'error'): void {
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.fillStyle = '#10131a'
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.fillStyle = tone === 'error' ? '#F59E0B' : '#8A93A6'
  ctx.font = `500 ${Math.max(8, rect.h * 0.045)}px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w * 0.9)
  ctx.restore()
}
