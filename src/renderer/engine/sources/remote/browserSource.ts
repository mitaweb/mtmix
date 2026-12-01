import type { InputConfig } from '@shared/types'
import { isBigDraw, PaintRateController, type PaintLevel } from '@shared/paintRate'
import {
  BROWSER_PORT_MESSAGE,
  browserAutoReload,
  type BrowserFrameMsg,
  type BrowserInput,
  type BrowserPortMsg,
  type BrowserRateMsg,
  type BrowserStatusMsg,
  type BrowserTextureHandle
} from '@shared/remoteInputs'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { acquireBrowserAudio, MAX_AUDIO_ATTEMPTS, retryDelayMs } from './audioCapture'
import { bgraToRgbaInPlace } from './bgra'
import { browserSurfaceKey } from './configKeys'
import { NO_ELECTRON_MESSAGE, remoteApi } from './remoteApi'

/**
 * Input "Trình duyệt web": main render trang offscreen. Đường chính: khung GPU (shared texture) → VideoFrame → drawImage vào
 * canvas bề mặt (không sao chép CPU). Dự phòng khi không có GPU: khung BGRA (chỉ vùng thay đổi) qua MessagePort.
 * Source báo main mức vẽ cần thiết (full/thumb/idle) theo nơi nó được vẽ, xem shared/paintRate.ts.
 * Âm thanh: lấy qua getDisplayMedia (capture frame của trang, xem audioCapture.ts) → `audioSource` là MediaStream một track;
 * router âm thanh thấy nó (poll 500 ms) rồi thêm kênh vào mixer. Mất track (trang chết/đổi tiến trình) thì tự xin lại.
 */
export type BrowserAudioState = 'pending' | 'live' | 'error'

const RATE_TICK_MS = 500
/** Một receiver texture cho cả renderer (preload chỉ có một), phân phối theo id input. */
const textureTargets = new Map<string, BrowserSource>()
let textureHooked = false
function hookTextures(): void {
  if (textureHooked) return
  const api = remoteApi()
  if (!api?.browser.setTextureReceiver) return
  textureHooked = true
  api.browser.setTextureReceiver((tex, meta) => {
    const target = textureTargets.get(meta.id)
    if (target) target.paintTexture(tex)
    else tex.release()
  })
}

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
  private readonly rate = new PaintRateController('full')
  private rateTimer: ReturnType<typeof setInterval> | null = null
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
    textureTargets.set(id, this)
    hookTextures()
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
    // Cổng mới (cả khi main dựng lại cửa sổ): main bắt đầu ở mức 'full', báo lại mức hiện tại nếu khác.
    this.rate.reset('full')
    if (!this.rateTimer) this.rateTimer = setInterval(() => this.reportLevel(this.rate.tick(performance.now())), RATE_TICK_MS)
  }

  private reportLevel(level: PaintLevel | null): void {
    if (!level) return
    const m: BrowserRateMsg = { type: 'rate', level }
    this.port?.postMessage(m)
  }

  /** Khung GPU từ main: vẽ vào bề mặt rồi trả texture ngay (số texture có hạn). */
  paintTexture(tex: BrowserTextureHandle): void {
    let vf: VideoFrame | null = null
    try {
      if (this.disposed) return
      vf = tex.getVideoFrame() as VideoFrame
      const s = this.surface
      if (s.width !== vf.displayWidth || s.height !== vf.displayHeight) {
        s.width = vf.displayWidth
        s.height = vf.displayHeight
      }
      this.sctx.globalCompositeOperation = 'copy' // thay cả alpha, không cần clearRect
      this.sctx.drawImage(vf, 0, 0)
      this.sctx.globalCompositeOperation = 'source-over'
      this.hasFrame = true
    } catch (e) {
      console.warn('[MTMix] Khung GPU của trang web lỗi:', e)
    } finally {
      vf?.close()
      tex.release()
    }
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
    this.reportLevel(this.rate.onDraw(performance.now(), isBigDraw(rect.w)))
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
    if (textureTargets.get(this.id) === this) textureTargets.delete(this.id)
    if (this.rateTimer) clearInterval(this.rateTimer)
    this.rateTimer = null
    if (this.port) {
      this.port.onmessage = null
      this.port.close()
      this.port = null
    }
    void remoteApi()?.browser.stop(this.id)
  }
}
