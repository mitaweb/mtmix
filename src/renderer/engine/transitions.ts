// Toán học thuần của transition: tiến độ 0..1 -> tham số vẽ cho hình cũ (outgoing) và hình mới (incoming).
// Không phụ thuộc canvas để test được.

import type { TransitionType } from '@shared/types'

export type TransitionKind = TransitionType

/** Hình chữ nhật cắt theo tỉ lệ khung (0..1). */
export interface ClipRect {
  x: number
  y: number
  w: number
  h: number
}

export interface DrawParams {
  alpha: number // 0..1
  scale: number // quanh tâm khung
  offsetX: number // theo chiều rộng khung (-1 = lệch trái nguyên khung)
  offsetY: number
  clip?: ClipRect
}

export interface TransitionFrame {
  outgoing: DrawParams
  incoming: DrawParams
  /** true: vẽ incoming trước (nằm dưới), outgoing đè lên. */
  incomingBelow: boolean
}

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n)
const smooth = (t: number): number => t * t * (3 - 2 * t)

const base = (): DrawParams => ({ alpha: 1, scale: 1, offsetX: 0, offsetY: 0 })

export const ZOOM_OUT_SCALE = 1.5
export const ZOOM_IN_START = 0.85

export function computeTransitionFrame(kind: TransitionKind, progress: number): TransitionFrame {
  const p = clamp01(progress)
  const outgoing = base()
  const incoming = base()
  let incomingBelow = false

  switch (kind) {
    case 'cut':
      incoming.alpha = p >= 1 ? 1 : 0
      break
    case 'fade':
      incoming.alpha = p
      break
    case 'wipe':
      incoming.clip = { x: 0, y: 0, w: p, h: 1 }
      break
    case 'slide': {
      const e = smooth(p)
      outgoing.offsetX = 0 - e + 0
      incoming.offsetX = 1 - e
      break
    }
    case 'zoom': {
      const e = smooth(p)
      incomingBelow = true
      outgoing.scale = 1 + (ZOOM_OUT_SCALE - 1) * e
      outgoing.alpha = 1 - p
      incoming.scale = ZOOM_IN_START + (1 - ZOOM_IN_START) * e
      break
    }
  }
  return { outgoing, incoming, incomingBelow }
}

/** Tiến độ theo thời gian thực (không theo số frame). */
export function progressFromTime(startedAt: number, now: number, durationMs: number): number {
  if (durationMs <= 0) return 1
  return clamp01((now - startedAt) / durationMs)
}

/** Fade in/out của kênh overlay: tiến alpha về đích với tốc độ 1/fadeMs mỗi ms. */
export function stepOverlayAlpha(current: number, target: number, dtMs: number, fadeMs: number): number {
  if (current === target) return current
  const step = fadeMs <= 0 ? 1 : dtMs / fadeMs
  return current < target ? Math.min(target, current + step) : Math.max(target, current - step)
}
