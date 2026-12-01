// Điều hướng slide PowerPoint (thuần). Chỉ số 0-based; "jump" nhận số hiển thị 1-based.

export function clampSlide(index: number, count: number): number {
  if (count <= 0 || !Number.isFinite(index)) return 0
  return Math.min(count - 1, Math.max(0, Math.floor(index)))
}

export const nextSlide = (index: number, count: number): number => clampSlide(index + 1, count)
export const prevSlide = (index: number, count: number): number => clampSlide(index - 1, count)
export const jumpSlide = (displayNumber: number, count: number): number => clampSlide(displayNumber - 1, count)

/** Tiến độ crossfade 0→1 theo thời gian đã trôi. duration <= 0 nghĩa là cắt thẳng. */
export function crossfadeProgress(elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0) return 1
  if (elapsedMs <= 0) return 0
  return Math.min(1, elapsedMs / durationMs)
}
