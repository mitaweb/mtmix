import type { NormRect } from '@shared/inputKinds2'
import { fitContain } from './draw'
import type { Rect } from './types'

export const FULL_CROP: NormRect = { x: 0, y: 0, w: 1, h: 1 }
const MIN_SIZE = 0.01

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))

/** Ép vùng cắt nằm trong khung 0..1, kích thước tối thiểu 1%. */
export function clampCrop(c: NormRect): NormRect {
  const w = clamp(c.w, MIN_SIZE, 1)
  const h = clamp(c.h, MIN_SIZE, 1)
  return { x: clamp(c.x, 0, 1 - w), y: clamp(c.y, 0, 1 - h), w, h }
}

/**
 * Cửa sổ nhìn (chuẩn hoá 0..1 theo khung nguồn) sau khi cắt + zoom + pan.
 * zoom >= 1 thu nhỏ cửa sổ quanh tâm vùng cắt; pan -1..1 dịch cửa sổ trong phần dư của vùng cắt.
 */
export function viewWindow(crop: NormRect, zoom: number, panX: number, panY: number): NormRect {
  const c = clampCrop(crop)
  const z = Math.max(1, Number.isFinite(zoom) ? zoom : 1)
  const w = c.w / z
  const h = c.h / z
  const px = (clamp(panX, -1, 1) + 1) / 2
  const py = (clamp(panY, -1, 1) + 1) / 2
  return { x: c.x + (c.w - w) * px, y: c.y + (c.h - h) * py, w, h }
}

export interface VirtualMapping {
  /** Phần của `rect` thực sự được vẽ (cũng là vùng clip). */
  dest: Rect
  /** Rect để gọi target.draw(): khi vẽ vào đây, đúng cửa sổ nhìn lọt vào `dest`. */
  target: Rect
}

/**
 * Tính rect vẽ input gốc sao cho chỉ `win` (chuẩn hoá theo khung nguồn) hiện trong `rect`,
 * giữ tỉ lệ (letterbox nếu vùng cắt khác tỉ lệ khung).
 */
export function virtualMapping(rect: Rect, win: NormRect): VirtualMapping {
  const dest = fitContain(win.w * rect.w, win.h * rect.h, rect)
  const tw = dest.w / win.w
  const th = dest.h / win.h
  return { dest, target: { x: dest.x - win.x * tw, y: dest.y - win.y * th, w: tw, h: th } }
}
