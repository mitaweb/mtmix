import { FONT_FAMILY } from './draw'
import { meterFraction } from './level'
import type { Rect } from './types'

/** Tên tệp từ đường dẫn Windows hoặc POSIX. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export interface AudioCardState {
  title: string
  subtitle?: string
  /** 0..1 */
  level: number
  /** Waveform tĩnh (0..1 mỗi cột) và tiến độ phát 0..1. */
  peaks?: ArrayLike<number>
  progress?: number
  tone?: 'info' | 'error'
}

const SEGMENTS = 32

/** Thẻ trung tính cho input chỉ có tiếng: tên + (waveform) + thanh mức. */
export function drawAudioCard(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number, s: AudioCardState): void {
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.beginPath()
  ctx.rect(rect.x, rect.y, rect.w, rect.h)
  ctx.clip()
  ctx.fillStyle = '#10131a'
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)

  const padX = rect.w * 0.06
  const innerW = rect.w - padX * 2
  const titleSize = Math.max(8, rect.h * 0.07)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = s.tone === 'error' ? '#F59E0B' : '#E6E9EF'
  ctx.font = `600 ${titleSize}px ${FONT_FAMILY}`
  ctx.fillText(s.title, rect.x + rect.w / 2, rect.y + rect.h * 0.2, innerW)
  if (s.subtitle) {
    ctx.fillStyle = '#8A93A6'
    ctx.font = `400 ${titleSize * 0.65}px ${FONT_FAMILY}`
    ctx.fillText(s.subtitle, rect.x + rect.w / 2, rect.y + rect.h * 0.3, innerW)
  }

  // Waveform
  if (s.peaks && s.peaks.length > 0) {
    const top = rect.y + rect.h * 0.4
    const h = rect.h * 0.3
    const cols = Math.max(1, Math.min(s.peaks.length, Math.floor(innerW / 3)))
    const colW = innerW / cols
    const played = Math.min(1, Math.max(0, s.progress ?? 0))
    for (let c = 0; c < cols; c++) {
      const v = s.peaks[Math.min(s.peaks.length - 1, Math.floor((c / cols) * s.peaks.length))]
      const bh = Math.max(1, v * h)
      ctx.fillStyle = (c + 0.5) / cols <= played ? '#6366F1' : '#2B3342'
      ctx.fillRect(rect.x + padX + c * colW, top + (h - bh) / 2, Math.max(1, colW - 1), bh)
    }
  }

  // Thanh mức phân đoạn (xanh/hổ phách/đỏ như mixer)
  const barTop = rect.y + rect.h * 0.78
  const barH = Math.max(4, rect.h * 0.07)
  const segW = innerW / SEGMENTS
  const lit = Math.round(Math.min(1, Math.max(0, s.level)) * SEGMENTS)
  for (let i = 0; i < SEGMENTS; i++) {
    const frac = (i + 1) / SEGMENTS
    const color = frac > 0.9 ? '#EF4444' : frac > 0.7 ? '#F59E0B' : '#22C55E'
    ctx.globalAlpha = alpha * (i < lit ? 1 : 0.18)
    ctx.fillStyle = color
    ctx.fillRect(rect.x + padX + i * segW, barTop, Math.max(1, segW - 2), barH)
  }
  ctx.restore()
}

/** Chuyển dBFS sang mức 0..1 của thẻ. */
export function levelFromDb(db: number): number {
  return meterFraction(db)
}
