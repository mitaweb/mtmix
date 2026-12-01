/** Đồng hồ tiêm vào được (mặc định performance.now) để test không phụ thuộc thời gian thật. */
export type Now = () => number

export const perfNow: Now = () => performance.now()

/** Đồng hồ bấm giờ: start / pause / reset, cộng dồn ms đã chạy. */
export class StopClock {
  private acc = 0
  private startedAt: number | null = null

  constructor(private readonly now: Now = perfNow) {}

  get running(): boolean {
    return this.startedAt !== null
  }

  start(): void {
    if (this.startedAt === null) this.startedAt = this.now()
  }

  pause(): void {
    if (this.startedAt !== null) {
      this.acc += this.now() - this.startedAt
      this.startedAt = null
    }
  }

  reset(running = false): void {
    this.acc = 0
    this.startedAt = running ? this.now() : null
  }

  /** Nhảy tới `ms` đã chạy, giữ nguyên trạng thái chạy/dừng. */
  seek(ms: number): void {
    this.acc = Math.max(0, ms)
    if (this.startedAt !== null) this.startedAt = this.now()
  }

  elapsed(): number {
    return this.acc + (this.startedAt === null ? 0 : this.now() - this.startedAt)
  }
}

/** Đồng hồ đếm lên / đếm xuống từ `baseMs` (đếm ngược, đồng hồ trận đấu). */
export class TimerClock {
  private readonly sw: StopClock
  constructor(
    now: Now = perfNow,
    public mode: 'up' | 'down' = 'down',
    public baseMs = 0
  ) {
    this.sw = new StopClock(now)
  }

  get running(): boolean {
    return this.sw.running
  }

  /** Giá trị hiện tại (ms). Đếm xuống không âm. */
  value(): number {
    const e = this.sw.elapsed()
    return this.mode === 'up' ? this.baseMs + e : Math.max(0, this.baseMs - e)
  }

  get finished(): boolean {
    return this.mode === 'down' && this.value() <= 0
  }

  start(): void {
    if (!this.finished) this.sw.start()
  }

  pause(): void {
    this.sw.pause()
  }

  /** Về giá trị ban đầu, đứng yên. */
  reset(): void {
    this.sw.reset(false)
  }
}
