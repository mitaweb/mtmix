import type { InputConfig } from '@shared/types'
import { BROWSER_PORT_MESSAGE, browserAutoReload, type BrowserFrameMsg, type BrowserInput, type BrowserPortMsg, type BrowserStatusMsg } from '@shared/remoteInputs'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { acquireBrowserAudio, MAX_AUDIO_ATTEMPTS, retryDelayMs } from './audioCapture'
import { bgraToRgbaInPlace } from './bgra'
import { browserSurfaceKey } from './configKeys'
import { NO_ELECTRON_MESSAGE, remoteApi } from './remoteApi'

/**
 * Input "Trình duyệt web": main render trang offscreen và gửi khung BGRA (chỉ vùng thay đổi) qua MessagePort;
 * ở đây ghép vào một canvas ngoài màn hình rồi vẽ ra như ảnh.
 * Âm thanh: lấy qua getDisplayMedia (capture frame của trang, xem audioCapture.ts) → `audioSource` là MediaStream một track;
 * router âm thanh thấy nó (poll 500 ms) rồi thêm kênh vào mixer. Mất track (trang chết/đổi tiến trình) thì tự xin lại.
 */
export type BrowserAudioState = 'pending' | 'live' | 'error'

export class BrowserSource implements InputSource {
  /** MediaStream chứa audio track của trang; null khi chưa có/đã mất (router sẽ gỡ kênh). */
  audioSource: MediaStream | null = null
  /** Trạng thái âm thanh cho UI (không ảnh hưởng `status` của hình). */
  audioState: BrowserAudioState = 'pending'
  /** Thông báo lỗi âm thanh (tiếng Việt) khi audioState === 'error'. */
  audioError: string | null = null
  private audioTrack: MediaStreamTrack | null = null
  private audioTimer: ReturnType<typeof setTimeout> | null = null
  private audioRun = 0
  private disposed = false
  private config: BrowserInput
  private readonly surface = document.createElement('canvas')
  private readonly sctx: CanvasRenderingContext2D
  private port: MessagePort | null = null
  private hasFrame = false
  private page: BrowserStatusMsg['status'] = 'loading'
  private failure: string | null = null

  constructor(
    readonly id: string,
    config: BrowserInput
  ) {
    this.config = config
    this.surface.width = config.width
    this.surface.height = config.height
    this.sctx = this.surface.getContext('2d', { willReadFrequently: false }) as CanvasRenderingContext2D
    const api = remoteApi()
    if (!api) {
      this.failure = NO_ELECTRON_MESSAGE
      return
    }
    window.addEventListener('message', this.onWindowMessage)
    void api.browser.start(config).then((r) => {
      if (!r.ok) {
        this.failure = r.error ?? 'Không mở được trang.'
        this.audioState = 'error'
        this.audioError = this.failure
        return
      }
      void this.acquireAudio(1)
    })
  }

  private async acquireAudio(attempt: number): Promise<void> {
    if (this.disposed) return
    const run = ++this.audioRun
    this.audioState = 'pending'
    const r = await acquireBrowserAudio(this.id)
    if (this.disposed || run !== this.audioRun) {
      if (r.ok) r.track.stop()
      return
    }
    if (!r.ok) {
      this.audioError = r.error
      if (attempt >= MAX_AUDIO_ATTEMPTS) {
        this.audioState = 'error'
        console.warn(`[MTMix] ${this.id}: ${r.error}`)
        return
      }
      this.audioTimer = setTimeout(() => void this.acquireAudio(attempt + 1), retryDelayMs(attempt))
      return
    }
    const track = r.track
    this.audioTrack = track
    this.audioError = null
    this.audioState = 'live'
    this.audioSource = new MediaStream([track])
    track.addEventListener('ended', () => {
      if (this.disposed || this.audioTrack !== track) return
      this.audioTrack = null
      this.audioSource = null // router gỡ kênh; xin lại sau một nhịp (trang có thể đang tải lại)
      this.audioTimer = setTimeout(() => void this.acquireAudio(1), 500)
    })
  }

  get status(): SourceStatus {
    if (this.failure || this.page === 'error') return 'error'
    return this.hasFrame ? 'ready' : 'loading'
  }

  private readonly onWindowMessage = (e: MessageEvent): void => {
    const d = e.data as BrowserPortMsg | undefined
    if (e.source !== window || d?.channel !== BROWSER_PORT_MESSAGE || d.id !== this.id || !e.ports[0]) return
    this.port?.close()
    const port = e.ports[0]
    port.onmessage = (ev: MessageEvent<BrowserFrameMsg | BrowserStatusMsg>) => this.onPortMessage(ev.data)
    this.port = port
  }

  private onPortMessage(m: BrowserFrameMsg | BrowserStatusMsg): void {
    if (m.type === 'status') {
      this.page = m.status
      this.failure = m.status === 'error' ? (m.message ?? 'Lỗi trang web.') : null
      return
    }
    try {
      this.paintFrame(m)
    } finally {
      this.port?.postMessage({ type: 'ack', seq: m.seq }) // luôn ack để main không dừng gửi
    }
  }

  private paintFrame(m: BrowserFrameMsg): void {
    const s = this.surface
    const full = m.x === 0 && m.y === 0 && m.w === m.frameW && m.h === m.frameH
    if (s.width !== m.frameW || s.height !== m.frameH) {
      if (!full) return // chờ khung đầy đủ sau khi đổi cỡ
      s.width = m.frameW
      s.height = m.frameH
    }
    const px = new Uint8ClampedArray(m.bitmap.buffer as ArrayBuffer, m.bitmap.byteOffset, m.w * m.h * 4)
    bgraToRgbaInPlace(px, this.config.transparent)
    this.sctx.putImageData(new ImageData(px, m.w, m.h), m.x, m.y)
    this.hasFrame = true
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    if (!this.hasFrame || this.failure) {
      const text = this.failure ?? (this.page === 'loading' ? 'Đang tải trang…' : 'Đang chờ khung hình…')
      drawMessage(ctx, rect, text, alpha, this.failure ? 'error' : 'info')
      return
    }
    const r = fitContain(this.surface.width, this.surface.height, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(this.surface, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig): boolean {
    const c = config as unknown as BrowserInput
    if (c.kind !== 'browser' || browserSurfaceKey(c) !== browserSurfaceKey(this.config)) return false
    const changed = c.css !== this.config.css || c.fps !== this.config.fps || browserAutoReload(c) !== browserAutoReload(this.config)
    this.config = c
    if (changed) void remoteApi()?.browser.update(c)
    return true
  }

  dispose(): void {
    this.disposed = true
    if (this.audioTimer) clearTimeout(this.audioTimer)
    const t = this.audioTrack
    this.audioTrack = null
    this.audioSource = null
    t?.stop()
    window.removeEventListener('message', this.onWindowMessage)
    if (this.port) {
      this.port.onmessage = null
      this.port.close()
      this.port = null
    }
    void remoteApi()?.browser.stop(this.id)
  }
}
