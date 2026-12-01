// Logic thuần cho thanh thời gian (timeline) của video / danh sách / tệp âm thanh: định dạng giờ,
// quy đổi toạ độ chuột -> thời điểm, cửa sổ Điểm vào / Điểm ra, bước khung hình, ước lượng fps.

const finite = (n: number): boolean => Number.isFinite(n)

/** mm:ss (h:mm:ss từ 1 giờ). Số xấu / âm -> 00:00. */
export function formatClock(sec: number): string {
  const s = finite(sec) && sec > 0 ? Math.floor(sec) : 0
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}

/** Dạng đọc được bằng tiếng Việt cho aria-valuetext: "1 phút 12 giây". */
export function formatSpoken(sec: number): string {
  const s = finite(sec) && sec > 0 ? Math.floor(sec) : 0
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const parts: string[] = []
  if (h) parts.push(`${h} giờ`)
  if (m) parts.push(`${m} phút`)
  if (r || parts.length === 0) parts.push(`${r} giây`)
  return parts.join(' ')
}

export function timeToFraction(t: number, duration: number): number {
  if (!finite(duration) || duration <= 0 || !finite(t)) return 0
  return Math.min(1, Math.max(0, t / duration))
}

export function fractionToTime(f: number, duration: number): number {
  if (!finite(duration) || duration <= 0 || !finite(f)) return 0
  return Math.min(1, Math.max(0, f)) * duration
}

/** Toạ độ X con trỏ -> thời điểm trên thanh [left, left+width]; kẹp trong [0, duration]. */
export function pointerToTime(clientX: number, left: number, width: number, duration: number): number {
  if (!finite(width) || width <= 0) return 0
  return fractionToTime((clientX - left) / width, duration)
}

/** Kẹp thời điểm tua. `beforeEnd`: chừa một chút trước cuối để không rơi vào trạng thái "ended". */
export function clampSeek(t: number, duration: number, beforeEnd = false): number {
  const lo = finite(t) ? Math.max(0, t) : 0
  if (!finite(duration) || duration <= 0) return lo
  const hi = beforeEnd ? Math.max(0, duration - 0.05) : duration
  return Math.min(hi, lo)
}

// ---------------------------------------------------------------- Điểm vào / Điểm ra

/** outSec = 0: không có Điểm ra (chạy tới hết). inSec = 0: từ đầu. */
export function normalizeWindow(inSec: unknown, outSec: unknown): { inSec: number; outSec: number } {
  const i = typeof inSec === 'number' && finite(inSec) && inSec > 0 ? inSec : 0
  const o = typeof outSec === 'number' && finite(outSec) && outSec > 0 ? outSec : 0
  return { inSec: i, outSec: o > i ? o : 0 }
}

export interface PlayWindow {
  start: number
  end: number
  /** true khi có Điểm vào hoặc Điểm ra hiệu lực (khi đó source tự xử lý lặp/dừng thay vì phần tử). */
  bounded: boolean
}

export function playWindow(inSec: number, outSec: number, duration: number): PlayWindow {
  const w = normalizeWindow(inSec, outSec)
  const known = finite(duration) && duration > 0
  let end = w.outSec > 0 ? w.outSec : known ? duration : Infinity
  if (known && end > duration) end = duration
  const outEffective = w.outSec > 0 && (!known || w.outSec < duration)
  return { start: w.inSec, end, bounded: w.inSec > 0 || outEffective }
}

export type WindowStep = { type: 'continue' } | { type: 'seek'; to: number } | { type: 'stop'; at: number }

/** Quyết định mỗi khung hình khi đang phát: tới Điểm ra thì lặp về Điểm vào hoặc dừng. */
export function stepAtTime(t: number, w: PlayWindow, loop: boolean): WindowStep {
  if (!w.bounded || !finite(w.end) || t < w.end) return { type: 'continue' }
  return loop ? { type: 'seek', to: w.start } : { type: 'stop', at: w.end }
}

// ---------------------------------------------------------------- khung hình

const DEFAULT_FPS = 30

/** Thời điểm của khung hình kế (dir=1) / trước (dir=-1), đặt giữa khung để trình phát không làm tròn về khung cũ. */
export function frameStepTarget(current: number, fps: number, dir: 1 | -1): number {
  const f = finite(fps) && fps > 0 ? fps : DEFAULT_FPS
  const idx = Math.floor((finite(current) ? Math.max(0, current) : 0) * f + 1e-6)
  const next = Math.max(0, idx + dir)
  return (next + 0.5) / f
}

const COMMON_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120]

/** Ước lượng fps từ requestVideoFrameCallback (mediaTime + presentedFrames). */
export class FpsEstimator {
  private last: { t: number; n: number } | null = null
  private deltas: number[] = []

  push(mediaTime: number, presentedFrames: number): void {
    const p = this.last
    this.last = { t: mediaTime, n: presentedFrames }
    if (!p) return
    const dt = mediaTime - p.t
    if (presentedFrames - p.n === 1 && dt > 0 && dt < 0.5) {
      this.deltas.push(dt)
      if (this.deltas.length > 60) this.deltas.shift()
    }
  }

  get fps(): number | null {
    if (this.deltas.length < 3) return null
    const s = [...this.deltas].sort((a, b) => a - b)
    const raw = 1 / s[Math.floor(s.length / 2)]
    const near = COMMON_FPS.find((c) => Math.abs(c - raw) / c < 0.02)
    return near ?? Math.round(raw * 100) / 100
  }
}
