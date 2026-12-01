export interface SlideFrame {
  /** Vị trí slide đang hiện (trong thứ tự phát), -1 nếu không có ảnh. */
  index: number
  /** Slide đang mờ dần vào (null nếu không có crossfade). */
  next: number | null
  /** Độ đục (0..1) của `next` vẽ chồng lên `index`. */
  fade: number
  /** Đã dừng ở slide cuối (không loop). */
  finished: boolean
}

/**
 * Mỗi slide hiện `intervalMs`; `fadeMs` cuối cùng của chu kỳ là crossfade sang slide kế.
 * Không loop: dừng ở slide cuối, không crossfade ra ngoài.
 */
export function slideshowFrame(elapsedMs: number, count: number, intervalMs: number, fadeMs: number, loop: boolean): SlideFrame {
  if (count <= 0) return { index: -1, next: null, fade: 0, finished: true }
  if (count === 1 || !(intervalMs > 0)) return { index: 0, next: null, fade: 0, finished: !loop }
  const e = Math.max(0, elapsedMs)
  const slot = Math.floor(e / intervalMs)
  if (!loop && slot >= count - 1) return { index: count - 1, next: null, fade: 0, finished: true }
  const index = slot % count
  const next = (index + 1) % count
  const fadeLen = Math.min(Math.max(0, fadeMs), intervalMs)
  const within = e - slot * intervalMs
  const fadeStart = intervalMs - fadeLen
  if (fadeLen <= 0 || within <= fadeStart) return { index, next: null, fade: 0, finished: false }
  return { index, next, fade: (within - fadeStart) / fadeLen, finished: false }
}

/**
 * Thời gian đã chạy mới để nhảy sang ảnh kế (+1) hoặc trước (-1), căn đầu chu kỳ ảnh.
 * Không loop: kẹp ở ảnh đầu / cuối. Loop: vòng quanh.
 */
export function skipElapsedMs(elapsedMs: number, count: number, intervalMs: number, loop: boolean, dir: 1 | -1): number {
  if (count <= 1 || !(intervalMs > 0)) return 0
  const slot = Math.floor(Math.max(0, elapsedMs) / intervalMs)
  const cur = loop ? slot % count : Math.min(slot, count - 1)
  let target = cur + dir
  if (target < 0) target = loop ? count - 1 : 0
  else if (target >= count) target = loop ? 0 : count - 1
  return target * intervalMs
}
