import { clampSeek, frameStepTarget } from '@shared/timeline'
import { getCompositor } from './engine'
import { isSeekable, type SeekableSource, type TimelineInfo } from './sources/types'

// Cầu nối UI / phím tắt -> source đang phát. Vị trí media là trạng thái lúc chạy: đọc thẳng từ source,
// tua thẳng vào source; không đi qua store (không render lại, không đánh dấu "chưa lưu").

function sourceOf(id: string): SeekableSource | null {
  const s = getCompositor()?.getSource(id)
  return isSeekable(s) ? s : null
}

export function readTimeline(id: string): TimelineInfo | null {
  return sourceOf(id)?.getTimeline() ?? null
}

export function seekTo(id: string, sec: number, opts?: { fast?: boolean }): boolean {
  const s = sourceOf(id)
  if (!s || !s.getTimeline()) return false
  s.seek(sec, opts)
  return true
}

/** Tua tương đối (âm = lùi). false nếu source chưa sẵn sàng. */
export function seekBy(id: string, deltaSec: number): boolean {
  const tl = readTimeline(id)
  if (!tl) return false
  return seekTo(id, clampSeek(tl.position + deltaSec, tl.duration, true))
}

/** Một khung hình kế / trước (fps ước lượng từ video, mặc định 30). */
export function stepFrame(id: string, dir: 1 | -1): boolean {
  const tl = readTimeline(id)
  if (!tl) return false
  return seekTo(id, clampSeek(frameStepTarget(tl.position, tl.fps ?? 30, dir), tl.duration, true))
}
