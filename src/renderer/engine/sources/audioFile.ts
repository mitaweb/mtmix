import type { InputConfig } from '@shared/types'
import type { AudioFileInput, ExtraInputConfig } from '@shared/inputKinds2'
import { toFileUrl } from '@shared/fileUrl'
import { baseName, drawAudioCard } from './audioCard'
import type { ExtraSourceDeps } from './deps'
import { computePeaks, peakAt, smoothLevel } from './level'
import { perfNow, type Now } from './clock'
import { MediaTransport } from './mediaTransport'
import type { InputSource, Rect, SeekableSource, SourceStatus, TimelineInfo } from './types'

const PEAK_BUCKETS = 600
/** Tệp lớn hơn mức này không giải mã waveform (tốn RAM); thẻ vẫn chạy, mức hiện theo thanh mô phỏng nhẹ. */
const MAX_DECODE_BYTES = 150 * 1024 * 1024

/**
 * Tệp âm thanh (mp3/wav/aac/ogg). audioSource là chính phần tử <audio> (mixer tạo MediaElementSource).
 * Không thể tự nối analyser vào phần tử (chỉ được nối một lần), nên waveform được giải mã riêng
 * bằng decodeAudioData và "mức" lấy từ đỉnh waveform tại thời điểm phát hiện tại.
 */
export class AudioFileSource implements InputSource, SeekableSource {
  status: SourceStatus = 'loading'
  readonly audio = new Audio()
  private path: string
  private c: AudioFileInput
  private peaks: Float32Array | null = null
  private level = 0
  private lastDraw = 0
  private disposed = false
  private readonly now: Now
  private readonly transport: MediaTransport
  private started = false
  private readonly deps: ExtraSourceDeps

  constructor(
    readonly id: string,
    config: AudioFileInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.deps = deps
    this.c = config
    this.path = config.path
    this.now = deps.now ?? perfNow
    const a = this.audio
    a.crossOrigin = 'anonymous'
    a.muted = true
    a.preload = 'auto'
    this.transport = new MediaTransport(a, {
      onStop: () => {
        this.c = { ...this.c, playing: false }
        this.deps.patchInput?.(this.id, { playing: false })
      }
    })
    this.transport.setWindow(config.inSec ?? 0, config.outSec ?? 0, config.loop)
    a.onloadeddata = () => {
      this.status = 'ready'
      if (!this.started) {
        this.started = true
        if (this.transport.windowStart > 0) this.transport.restart()
      }
    }
    a.onended = () => {
      this.transport.handleEnded()
    }
    a.onerror = () => {
      this.status = 'error'
    }
    if (this.path) {
      a.src = toFileUrl(this.path)
      if (config.playing) void a.play().catch(() => undefined)
      void this.decodePeaks()
    } else {
      this.status = 'error'
    }
  }

  /** Số giây còn lại; null khi chưa biết thời lượng. */
  get remainingSec(): number | null {
    const a = this.audio
    return Number.isFinite(a.duration) && a.duration > 0 ? Math.max(0, a.duration - a.currentTime) : null
  }

  getTimeline(): TimelineInfo | null {
    return this.transport.info()
  }

  seek(sec: number, opts?: { fast?: boolean }): void {
    this.transport.seek(sec, opts)
  }

  get audioSource(): HTMLMediaElement | null {
    return this.path ? this.audio : null
  }

  onAudioRouted(): void {
    this.audio.muted = false
  }

  private async decodePeaks(): Promise<void> {
    try {
      const res = await fetch(toFileUrl(this.path))
      const len = Number(res.headers.get('content-length') ?? 0)
      if (len > MAX_DECODE_BYTES) return
      const buf = await res.arrayBuffer()
      if (this.disposed || buf.byteLength > MAX_DECODE_BYTES) return
      const ctx = new OfflineAudioContext(1, 1, 44100)
      const decoded = await ctx.decodeAudioData(buf)
      if (this.disposed) return
      this.peaks = computePeaks(decoded.getChannelData(0), PEAK_BUCKETS)
    } catch {
      /* không có waveform: vẫn phát bình thường */
    }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const a = this.audio
    this.transport.tick()
    const t = this.now()
    const dt = this.lastDraw ? t - this.lastDraw : 16
    this.lastDraw = t
    const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0
    const playing = !a.paused && !a.ended
    let target = 0
    if (playing) target = this.peaks ? peakAt(this.peaks, a.currentTime * 1000, dur * 1000) : 0.35 + 0.25 * Math.abs(Math.sin(t / 180))
    this.level = smoothLevel(this.level, target, dt)

    if (this.status === 'error') {
      drawAudioCard(ctx, rect, alpha, { title: this.path ? baseName(this.path) : 'Chưa chọn tệp', subtitle: 'Không mở được tệp âm thanh', level: 0, tone: 'error' })
      return
    }
    drawAudioCard(ctx, rect, alpha, {
      title: baseName(this.path),
      // Giờ đã/tổng hiện ở nhãn của thanh tua trên ô input; thẻ chỉ giữ trạng thái tải.
      subtitle: this.status === 'loading' ? 'Đang tải…' : undefined,
      level: this.level,
      peaks: this.peaks ?? undefined,
      progress: dur ? a.currentTime / dur : 0
    })
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'audioFile' || config.path !== this.path) return false
    const prev = this.c
    this.c = config
    const a = this.audio
    this.transport.setWindow(config.inSec ?? 0, config.outSec ?? 0, config.loop)
    if (config.restartToken !== prev.restartToken) {
      this.transport.restart()
      void a.play().catch(() => undefined)
    } else if (config.playing !== prev.playing) {
      if (config.playing) {
        this.transport.beforePlay()
        void a.play().catch(() => undefined)
      } else a.pause()
    }
    return true
  }

  dispose(): void {
    this.disposed = true
    const a = this.audio
    a.onloadeddata = null
    a.onerror = null
    a.onended = null
    this.transport.dispose()
    a.pause()
    a.removeAttribute('src')
    a.load()
  }
}
