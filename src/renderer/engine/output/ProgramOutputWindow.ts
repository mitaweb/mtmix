import {
  OUTPUT_CURSOR_IDLE_MS,
  OUTPUT_DOCUMENT_CSS,
  OUTPUT_FRAME_NAME,
  buildOutputFeatures,
  capBackingSize,
  mirrorDestRect,
  outputBackingSize,
  OUTPUT_MIRROR_FPS,
  type Rect
} from './geometry'
import { FramePacer } from './pacer'
import { STILL_REFRESH_MS } from '../stillness'
import { FrameListeners } from '../frameListeners'

export interface OutputDisplay {
  id: number
  label: string
  bounds: Rect
  primary: boolean
}

/**
 * Mo cua so output fullscreen tren mot display. Child dung chung process renderer voi cua so chinh nen
 * canvas Program duoc copy thang (GPU) vao canvas cua child sau moi frame cua compositor (nhip Program, van chay khi
 * cua so chinh thu nho), khong encode/decode, khong tran 30 fps nhu captureStream -> video. Neu khong lay duoc context 2D thi
 * quay lai duong cu: <video>.srcObject = captureStream().
 * open() phai chay trong renderer chinh.
 */
export class ProgramOutputWindow {
  private child: Window | null = null
  private stream: MediaStream | null = null
  private unsubscribe: (() => void) | null = null
  private poll: number | null = null
  private idleTimer: number | null = null
  private closedCbs = new Set<() => void>()
  /** Phát sau mỗi lần copy Program sang cửa sổ output (đo nhịp mirror cho nhật ký hiệu năng). */
  readonly mirrorFrames = new FrameListeners()

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly getDisplays: () => Promise<OutputDisplay[]>,
    private readonly subscribeFrames: (cb: () => void) => () => void,
    private readonly fps = 30,
    /** Hình Program đang đứng yên: không gửi lại cùng một khung (màn hình 2 không dây khỏi phải nén). */
    private readonly isStill: () => boolean = () => false
  ) {}

  get isOpen(): boolean {
    return !!this.child && !this.child.closed
  }

  onClosed(cb: () => void): () => void {
    this.closedCbs.add(cb)
    return () => this.closedCbs.delete(cb)
  }

  async open(displayId: number): Promise<boolean> {
    if (this.isOpen) this.close()
    const displays = await this.getDisplays()
    const d = displays.find((x) => x.id === displayId) ?? displays.find((x) => x.primary) ?? displays[0]
    if (!d) return false
    const child = window.open('about:blank', OUTPUT_FRAME_NAME, buildOutputFeatures(d.id, d.bounds))
    if (!child) return false
    this.child = child
    this.buildDocument(child)

    if (!this.startMirror(child)) this.startStream(child)

    child.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') child.close()
    })
    // Chi xu ly khi chinh child nay dong: pagehide muon cua child cu (doi man hinh / mo lai) khong duoc xoa child moi.
    child.addEventListener('pagehide', () => {
      if (this.child === child) this.handleClosed()
    })
    // pagehide khong dam bao khi cua so bi dong tu main -> poll `closed`.
    this.poll = window.setInterval(() => {
      if (!this.child || this.child.closed) this.handleClosed()
    }, 500)
    return true
  }

  close(): void {
    const c = this.child
    this.handleClosed()
    try {
      c?.close()
    } catch {
      /* da dong */
    }
  }

  /** Duong chinh: canvas trong child, copy Program sau moi frame cua compositor. Tra false neu khong dung duoc. */
  private startMirror(child: Window): boolean {
    let out: HTMLCanvasElement
    let ctx: CanvasRenderingContext2D | null
    try {
      const doc = child.document
      out = doc.createElement('canvas')
      out.id = 'out'
      ctx = out.getContext('2d', { alpha: false })
      if (!ctx) return false
      doc.body.appendChild(out)
    } catch {
      return false
    }
    const src = this.canvas
    let dirty = true
    let bw = 0
    let bh = 0
    let sw = 0
    let sh = 0
    let dx = 0
    let dy = 0
    let dw = 0
    let dh = 0
    // Copy theo nhip compositor (sau moi frame Program), khong dung rAF cua child: vsync cua man hinh chieu
    // (vd 30 Hz) khong con keo cham cua so chinh. Frame thua bi compositor cua child bo.
    let lastCopy = -Infinity
    const pacer = new FramePacer(OUTPUT_MIRROR_FPS)
    const copy = (): void => {
      if (this.child !== child || child.closed) return
      // Tối đa OUTPUT_MIRROR_FPS lần/giây (khi cửa sổ chính hiển thị, compositor chạy 60 Hz).
      const now = performance.now()
      const due = pacer.due(now)
      if (!dirty) {
        if (!due) return
        if (this.isStill() && now - lastCopy < STILL_REFRESH_MS) {
          this.mirrorFrames.emit() // Output đã đúng hình: vẫn tính là đúng nhịp
          return
        }
      }
      lastCopy = now
      if (dirty || src.width !== sw || src.height !== sh) {
        const size = capBackingSize(outputBackingSize(child.innerWidth, child.innerHeight, child.devicePixelRatio), src.width, src.height)
        if (size.width !== bw || size.height !== bh) {
          bw = out.width = size.width
          bh = out.height = size.height
        }
        sw = src.width
        sh = src.height
        const r = mirrorDestRect(sw, sh, bw, bh)
        dx = r.x
        dy = r.y
        dw = r.width
        dh = r.height
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, bw, bh)
        dirty = false
      }
      if (sw > 0 && sh > 0) ctx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh)
      this.mirrorFrames.emit()
    }
    child.addEventListener('resize', () => {
      dirty = true
    })
    copy()
    this.unsubscribe = this.subscribeFrames(copy)
    return true
  }

  /** Duong du phong: captureStream -> <video> (cham hon, tran fps). */
  private startStream(child: Window): void {
    const doc = child.document
    const video = doc.createElement('video')
    video.id = 'out'
    video.muted = true
    video.autoplay = true
    video.playsInline = true
    video.disablePictureInPicture = true
    doc.body.appendChild(video)
    const stream = this.canvas.captureStream(this.fps)
    this.stream = stream
    video.srcObject = stream
    void video.play().catch(() => {})
  }

  private buildDocument(child: Window): void {
    const doc = child.document
    doc.title = 'MTMix - Program Output'
    doc.head.innerHTML = `<meta charset="utf-8"><style>${OUTPUT_DOCUMENT_CSS}</style>`
    doc.body.innerHTML = ''

    const wake = (): void => {
      doc.body.classList.remove('idle')
      if (this.idleTimer !== null) child.clearTimeout(this.idleTimer)
      this.idleTimer = child.setTimeout(() => doc.body.classList.add('idle'), OUTPUT_CURSOR_IDLE_MS)
    }
    doc.addEventListener('mousemove', wake)
    wake()
  }

  private handleClosed(): void {
    if (!this.child && !this.stream) return
    if (this.poll !== null) window.clearInterval(this.poll)
    this.poll = null
    this.idleTimer = null
    this.unsubscribe?.()
    this.unsubscribe = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.child = null
    this.closedCbs.forEach((cb) => cb())
  }
}
