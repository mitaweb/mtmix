/** Thu phóng danh sách input bằng Ctrl + lăn chuột: mỗi nấc 10%, trong khoảng 50%–150%. */
export const STRIP_ZOOM_MIN = 0.5
export const STRIP_ZOOM_MAX = 1.5
export const STRIP_ZOOM_STEP = 0.1
export const STRIP_ZOOM_KEY = 'mtmix.stripZoom'

const clamp = (z: number): number => Math.min(STRIP_ZOOM_MAX, Math.max(STRIP_ZOOM_MIN, Math.round(z * 10) / 10))

/**
 * deltaY < 0 (lăn lên) phóng to; > 0 thu nhỏ; 0 giữ nguyên.
 * `fitMax`: mức lớn nhất để một hàng ô vẫn nằm trọn trong khung danh sách (giao diện đo rồi truyền vào).
 */
export function nextStripZoom(current: number, deltaY: number, fitMax: number = STRIP_ZOOM_MAX): number {
  if (deltaY === 0) return current
  if (deltaY > 0) return clamp(current - STRIP_ZOOM_STEP)
  const next = clamp(current + STRIP_ZOOM_STEP)
  return next > fitMax + 1e-9 ? current : next
}

export function parseStripZoom(raw: string | null): number {
  const n = raw === null ? NaN : Number(raw)
  return Number.isFinite(n) ? clamp(n) : 1
}

/** Chiều cao khung danh sách input (px), đổi bằng cách kéo mép trên. */
export const STRIP_HEIGHT_DEFAULT = 332
export const STRIP_HEIGHT_MIN = 200
export const STRIP_HEIGHT_KEY = 'mtmix.stripHeight'

/** Tối thiểu 200 px; tối đa 70% chiều cao cửa sổ để Preview / Program vẫn còn chỗ. */
export function clampStripHeight(h: number, windowH: number): number {
  const max = Math.max(STRIP_HEIGHT_MIN, Math.floor(windowH * 0.7))
  return Math.round(Math.min(max, Math.max(STRIP_HEIGHT_MIN, h)))
}
