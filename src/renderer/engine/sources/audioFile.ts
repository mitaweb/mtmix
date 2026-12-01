import type { InputConfig } from '@shared/types'
import type { AudioFileInput, ExtraInputConfig } from '@shared/inputKinds2'
import { toFileUrl } from '@shared/fileUrl'
import { baseName, drawAudioCard } from './audioCard'
import type { ExtraSourceDeps } from './deps'
import { computePeaks, peakAt, smoothLevel } from './level'
import { perfNow, type Now } from './clock'
import type { InputSource, Rect, SourceStatus } from './types'

const PEAK_BUCKETS = 600
/** Tệp lớn hơn mức này không giải mã waveform (tốn RAM); thẻ vẫn chạy, mức hiện theo thanh mô phỏng nhẹ. */
const MAX_DECODE_BYTES = 150 * 1024 * 1024

/**
 * Tệp âm thanh (mp3/wav/aac/ogg). audioSource là chính phần tử <audio> (mixer tạo MediaElementSource).
 * Không thể tự nối analyser vào phần tử (chỉ được nối một lần), nên waveform được giải mã riêng
 * bằng decodeAudioData và "mức" lấy từ đỉnh waveform tại thời điểm phát hiện tại.
 */
export class AudioFileSource implements InputSource {
  status: SourceStatus = 'loading'
  readonly audio = new Audio()
  private path: string
  private c: AudioFileInput
  private peaks: Float32Array | null = null
  private level = 0
  private lastDraw = 0
  private disposed = false
  private readonly now: Now

  constructor(
    readonly id: string,
    config: AudioFileInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.path = config.path
    this.now = deps.now ?? perfNow
    const a = this.audio
    a.crossOrigin = 'anonymous'
    a.muted = true
    a.preload = 'auto'
    a.loop = config.loop
    a.onloadeddata = () => {
      this.status = 'ready'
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
      subtitle: this.status === 'loading' ? 'Đang tải…' : dur ? `${fmt(a.currentTime)} / ${fmt(dur)}` : undefined,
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
    a.loop = config.loop
    if (config.restartToken !== prev.restartToken) {
      a.currentTime = 0
      void a.play().catch(() => undefined)
    } else if (config.playing !== prev.playing) {
      if (config.playing) void a.play().catch(() => undefined)
      else a.pause()
    }
    return true
  }

  dispose(): void {
    this.disposed = true
    const a = this.audio
    a.onloadeddata = null
    a.onerror = null
    a.pause()
    a.removeAttribute('src')
    a.load()
  }
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
