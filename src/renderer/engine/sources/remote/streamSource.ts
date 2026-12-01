import type { InputConfig } from '@shared/types'
import type { StreamInput, StreamStatus } from '@shared/remoteInputs'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { streamConnectionKey } from './configKeys'
import { MseFeeder } from './mseFeeder'
import { NO_ELECTRON_MESSAGE, remoteApi, subscribeStream } from './remoteApi'

/**
 * Input "Luồng mạng": ffmpeg (main) → fragmented MP4 → MediaSource → <video> → canvas.
 * audioSource = phần tử <video> (giống VideoSource: muted tới khi mixer nối, rồi onAudioRouted bỏ tắt tiếng).
 */
export class StreamSource implements InputSource {
  readonly video = document.createElement('video')
  private config: StreamInput
  private readonly feeder: MseFeeder
  private netStatus: StreamStatus | null = null
  private failure: string | null = null
  private readonly unsubscribe: () => void

  constructor(
    readonly id: string,
    config: StreamInput
  ) {
    this.config = config
    const v = this.video
    v.muted = true
    v.playsInline = true
    v.autoplay = true
    v.disableRemotePlayback = true
    this.feeder = new MseFeeder(v)
    this.feeder.onError = (m) => {
      this.failure = m
    }
    v.onerror = () => this.feeder.recover()

    const api = remoteApi()
    if (!api) {
      this.failure = NO_ELECTRON_MESSAGE
      this.unsubscribe = () => undefined
      return
    }
    this.unsubscribe = subscribeStream(id, {
      onData: (m) => this.feeder.push(m.generation, m.data),
      onStatus: (s) => {
        this.netStatus = s
        if (s.status === 'live') this.failure = null
      }
    })
    void api.stream.start(config).then((r) => {
      if (!r.ok) this.failure = r.error ?? 'Không bắt đầu được luồng.'
    })
  }

  private get hasFrame(): boolean {
    return this.video.videoWidth > 0 && this.video.readyState >= 2
  }

  get status(): SourceStatus {
    if (this.failure || this.netStatus?.status === 'error') return 'error'
    return this.hasFrame && this.netStatus?.status === 'live' ? 'ready' : 'loading'
  }

  get audioSource(): HTMLMediaElement {
    return this.video
  }

  onAudioRouted(): void {
    this.video.muted = false
  }

  private message(): { text: string; tone: 'info' | 'error' } {
    if (this.failure) return { text: this.failure, tone: 'error' }
    const s = this.netStatus
    switch (s?.status) {
      case 'error':
        return { text: `Lỗi: ${s.error ?? 'không rõ'}`, tone: 'error' }
      case 'reconnecting':
        return { text: `Mất tín hiệu, đang kết nối lại (lần ${s.attempt})…`, tone: 'info' }
      case 'live':
        return { text: 'Đang nhận dữ liệu…', tone: 'info' }
      default:
        return this.config.mode === 'listen'
          ? { text: `Đang chờ nguồn đẩy tới cổng ${this.config.listenPort}…`, tone: 'info' }
          : { text: 'Đang kết nối…', tone: 'info' }
    }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const v = this.video
    // Khi đang kết nối lại vẫn giữ khung cuối của <video> nếu có; chỉ hiện thông báo khi chưa có hình.
    if (!this.hasFrame || this.failure) {
      const m = this.message()
      drawMessage(ctx, rect, m.text, alpha, m.tone)
      return
    }
    const r = fitContain(v.videoWidth, v.videoHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(v, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig): boolean {
    const c = config as unknown as StreamInput
    if (c.kind !== 'stream' || streamConnectionKey(c) !== streamConnectionKey(this.config)) return false
    this.config = c
    return true
  }

  dispose(): void {
    this.unsubscribe()
    void remoteApi()?.stream.stop(this.id)
    this.video.onerror = null
    this.feeder.dispose()
  }
}
