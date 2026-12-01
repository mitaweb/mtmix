export interface FrameTimeline {
  /** Thời điểm kết thúc (ms, luỹ kế) của từng khung. */
  ends: number[]
  total: number
}

/** GIF có thể ghi delay 0/10 ms; trình duyệt thường coi như 100 ms. */
export const MIN_FRAME_MS = 20
export const DEFAULT_FRAME_MS = 100

export function normalizeFrameMs(ms: number): number {
  if (!Number.isFinite(ms) || ms < MIN_FRAME_MS) return DEFAULT_FRAME_MS
  return ms
}

export function buildTimeline(durationsMs: number[]): FrameTimeline {
  const ends: number[] = []
  let acc = 0
  for (const d of durationsMs) {
    acc += normalizeFrameMs(d)
    ends.push(acc)
  }
  return { ends, total: acc }
}

/** Chuỗi ảnh: mọi khung cùng thời lượng 1000/fps. */
export function sequenceDurations(count: number, fps: number): number[] {
  const ms = 1000 / Math.max(0.1, fps)
  return Array.from({ length: count }, () => ms)
}

/** Chỉ số khung hiển thị tại thời điểm t. Không loop: dừng ở khung cuối. */
export function frameAtTime(tl: FrameTimeline, tMs: number, loop: boolean): number {
  const n = tl.ends.length
  if (n === 0) return -1
  if (tl.total <= 0) return 0
  let t = Math.max(0, tMs)
  if (t >= tl.total) {
    if (!loop) return n - 1
    t = t % tl.total
  }
  let lo = 0
  let hi = n - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (tl.ends[mid] > t) hi = mid
    else lo = mid + 1
  }
  return lo
}
