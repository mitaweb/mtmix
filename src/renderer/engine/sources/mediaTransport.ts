import { FpsEstimator, clampSeek, playWindow, stepAtTime, normalizeWindow, type PlayWindow } from '@shared/timeline'
import type { TimelineInfo } from './types'

/** Phần của HTMLMediaElement mà transport dùng (để test bằng đối tượng giả). */
export interface MediaLike {
  currentTime: number
  readonly duration: number
  readonly paused: boolean
  readonly ended: boolean
  readonly seeking: boolean
  loop: boolean
  fastSeek?(t: number): void
  pause(): void
  play(): Promise<void>
  addEventListener(ev: string, fn: () => void): void
  removeEventListener(ev: string, fn: () => void): void
}

export interface TransportOpts {
  /** Phát tới Điểm ra mà không lặp: source ghi `playing: false` vào cấu hình. */
  onStop(): void
  /** false: phần tử tự quản `loop` (danh sách phát). */
  manageLoop?: boolean
}

/**
 * Tua + Điểm vào/ra cho một phần tử media. Chỉ giữ trạng thái runtime, không đụng store.
 * - Kéo thả: `seek(t,{fast:true})` dùng fastSeek nếu có; nếu không, mỗi lúc chỉ một lần tua dở, mục tiêu mới nhất
 *   được áp khi `seeked` (không dồn hàng đợi tua làm giật).
 * - `tick()` gọi mỗi khung vẽ (và `timeupdate`): tới Điểm ra thì lặp về Điểm vào hoặc dừng.
 */
export class MediaTransport {
  private win: PlayWindow = { start: 0, end: Infinity, bounded: false }
  private inSec = 0
  private outSec = 0
  private loop = false
  private pending: number | null = null
  private readonly fpsEst = new FpsEstimator()
  private fpsDone = false
  private rvfc = 0
  private readonly onSeeked = (): void => {
    if (this.pending !== null && !this.el.seeking) {
      const t = this.pending
      this.pending = null
      this.el.currentTime = t
    }
  }
  private readonly onTime = (): void => this.tick()

  constructor(
    private readonly el: MediaLike,
    private readonly opts: TransportOpts
  ) {
    el.addEventListener('seeked', this.onSeeked)
    el.addEventListener('timeupdate', this.onTime)
    const v = el as unknown as HTMLVideoElement
    if (typeof v.requestVideoFrameCallback === 'function') {
      const on = (_now: number, meta: VideoFrameCallbackMetadata): void => {
        this.fpsEst.push(meta.mediaTime, meta.presentedFrames)
        if (this.fpsEst.fps !== null && this.fpsEst.fps > 0) this.fpsDone = true
        if (!this.fpsDone) this.rvfc = v.requestVideoFrameCallback(on)
      }
      this.rvfc = v.requestVideoFrameCallback(on)
    }
  }

  dispose(): void {
    this.el.removeEventListener('seeked', this.onSeeked)
    this.el.removeEventListener('timeupdate', this.onTime)
    const v = this.el as unknown as HTMLVideoElement
    if (this.rvfc && typeof v.cancelVideoFrameCallback === 'function') v.cancelVideoFrameCallback(this.rvfc)
  }

  setWindow(inSec: number, outSec: number, loop: boolean): void {
    const w = normalizeWindow(inSec, outSec)
    this.inSec = w.inSec
    this.outSec = w.outSec
    this.loop = loop
    this.refresh()
  }

  private refresh(): void {
    this.win = playWindow(this.inSec, this.outSec, this.el.duration)
    if (this.opts.manageLoop !== false) this.el.loop = this.loop && !this.win.bounded
  }

  get windowStart(): number {
    return this.win.start
  }

  seek(sec: number, o: { fast?: boolean } = {}): void {
    const el = this.el
    const t = clampSeek(sec, el.duration)
    if (o.fast) {
      if (typeof el.fastSeek === 'function') {
        el.fastSeek(t)
        return
      }
      if (el.seeking) {
        this.pending = t
        return
      }
    }
    this.pending = null
    el.currentTime = t
  }

  /** Tua theo `delta` giây so với vị trí hiện tại. */
  seekBy(delta: number): void {
    this.seek(this.el.currentTime + delta)
  }

  /** Phát lại từ đầu: về Điểm vào (hoặc 0). */
  restart(): void {
    this.refresh()
    this.pending = null
    this.el.currentTime = this.win.start
  }

  /** Gọi trước `play()`: đang ở cuối cửa sổ / hết tệp thì về Điểm vào. */
  beforePlay(): void {
    this.refresh()
    if (!this.win.bounded && !this.el.ended) return
    const t = this.el.currentTime
    if (this.el.ended || (Number.isFinite(this.win.end) && t >= this.win.end - 0.02)) this.el.currentTime = this.win.start
  }

  /** Phần tử báo hết tệp. true = đã xử lý (lặp về Điểm vào), false = để source dừng như thường. */
  handleEnded(): boolean {
    this.refresh()
    if (this.loop && this.win.bounded) {
      this.el.currentTime = this.win.start
      void this.el.play().catch(() => undefined)
      return true
    }
    return false
  }

  tick(): void {
    const el = this.el
    if (el.paused || !this.win.bounded) return
    this.refresh()
    const step = stepAtTime(el.currentTime, this.win, this.loop)
    if (step.type === 'seek') {
      this.pending = null
      el.currentTime = step.to
    } else if (step.type === 'stop') {
      el.pause()
      el.currentTime = step.at
      this.opts.onStop()
    }
  }

  info(extra: Pick<TimelineInfo, 'itemIndex' | 'itemCount'> = {}): TimelineInfo | null {
    const el = this.el
    if (!Number.isFinite(el.duration) || el.duration <= 0) return null
    return {
      position: el.currentTime,
      duration: el.duration,
      playing: !el.paused && !el.ended,
      inSec: this.inSec,
      outSec: this.outSec,
      fps: this.fpsEst.fps,
      ...extra
    }
  }
}
