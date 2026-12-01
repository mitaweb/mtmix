import type { InputConfig } from '@shared/types'
import { BROWSER_PORT_MESSAGE, type BrowserFrameMsg, type BrowserInput, type BrowserPortMsg, type BrowserStatusMsg } from '@shared/remoteInputs'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { bgraToRgbaInPlace } from './bgra'
import { browserSurfaceKey } from './configKeys'
import { NO_ELECTRON_MESSAGE, remoteApi } from './remoteApi'

/**
 * Input "Trình duyệt web": main render trang offscreen và gửi khung BGRA (chỉ vùng thay đổi) qua MessagePort;
 * ở đây ghép vào một canvas ngoài màn hình rồi vẽ ra như ảnh. Chưa hỗ trợ âm thanh của trang (audioSource = null).
 */
export class BrowserSource implements InputSource {
  readonly audioSource = null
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
      if (!r.ok) this.failure = r.error ?? 'Không mở được trang.'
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
    const changed = c.css !== this.config.css || c.fps !== this.config.fps
    this.config = c
    if (changed) void remoteApi()?.browser.update(c)
    return true
  }

  dispose(): void {
    window.removeEventListener('message', this.onWindowMessage)
    if (this.port) {
      this.port.onmessage = null
      this.port.close()
      this.port = null
    }
    void remoteApi()?.browser.stop(this.id)
  }
}
