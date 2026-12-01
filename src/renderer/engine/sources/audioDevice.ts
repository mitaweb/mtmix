import type { InputConfig } from '@shared/types'
import type { AudioDeviceInput, ExtraInputConfig } from '@shared/inputKinds2'
import { measureLevel } from '../audio/math'
import { drawAudioCard } from './audioCard'
import type { ExtraSourceDeps } from './deps'
import { meterFraction, smoothLevel } from './level'
import { perfNow, type Now } from './clock'
import type { InputSource, Rect, SourceStatus } from './types'

/**
 * Thiết bị âm thanh (micro / line-in / audio của capture card).
 * Mặc định tắt echoCancellation / noiseSuppression / autoGainControl để mixer toàn quyền gain.
 * Mức hiển thị lấy từ AnalyserNode riêng (MediaStreamSource có thể nối nhiều nơi).
 */
export class AudioDeviceSource implements InputSource {
  status: SourceStatus = 'loading'
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private buf: Float32Array<ArrayBuffer> | null = null
  private level = 0
  private lastDraw = 0
  private errorText = 'Đang mở…'
  private disposed = false
  private readonly c: AudioDeviceInput
  private readonly now: Now

  constructor(
    readonly id: string,
    config: AudioDeviceInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.now = deps.now ?? perfNow
    void this.open()
  }

  get audioSource(): MediaStream | null {
    return this.stream
  }

  private async open(): Promise<void> {
    const c = this.c
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(c.deviceId ? { deviceId: { exact: c.deviceId } } : {}),
          echoCancellation: c.echoCancellation,
          noiseSuppression: c.noiseSuppression,
          autoGainControl: c.autoGainControl
        },
        video: false
      })
      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      const ctx = new AudioContext()
      const src = ctx.createMediaStreamSource(stream)
      const an = ctx.createAnalyser()
      an.fftSize = 1024
      src.connect(an) // không nối ra loa
      this.ctx = ctx
      this.analyser = an
      this.buf = new Float32Array(an.fftSize)
      void ctx.resume().catch(() => undefined)
      this.status = 'ready'
    } catch (e) {
      this.errorText = e instanceof Error && e.name === 'NotAllowedError' ? 'Bị chặn quyền truy cập' : 'Không mở được thiết bị'
      this.status = 'error'
    }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const t = this.now()
    const dt = this.lastDraw ? t - this.lastDraw : 16
    this.lastDraw = t
    if (this.analyser && this.buf) {
      this.analyser.getFloatTimeDomainData(this.buf)
      const next = meterFraction(measureLevel(this.buf).peakDb)
      this.level = smoothLevel(this.level, next, dt)
    }
    const name = this.c.deviceLabel || (this.c.deviceId ? 'Thiết bị âm thanh' : 'Micro mặc định')
    drawAudioCard(ctx, rect, alpha, {
      title: name,
      subtitle: this.status === 'error' ? this.errorText : this.status === 'loading' ? 'Đang mở…' : 'Đang thu',
      level: this.status === 'ready' ? this.level : 0,
      tone: this.status === 'error' ? 'error' : 'info'
    })
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    return (
      config.kind === 'audioDevice' &&
      config.deviceId === this.c.deviceId &&
      config.echoCancellation === this.c.echoCancellation &&
      config.noiseSuppression === this.c.noiseSuppression &&
      config.autoGainControl === this.c.autoGainControl
    )
  }

  dispose(): void {
    this.disposed = true
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.ctx?.close().catch(() => undefined)
    this.ctx = null
    this.analyser = null
  }
}
