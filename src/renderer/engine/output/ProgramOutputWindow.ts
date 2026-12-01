import { OUTPUT_CURSOR_IDLE_MS, OUTPUT_DOCUMENT_CSS, OUTPUT_FRAME_NAME, buildOutputFeatures, type Rect } from './geometry'

export interface OutputDisplay {
  id: number
  label: string
  bounds: Rect
  primary: boolean
}

/**
 * Mo cua so output fullscreen tren mot display, hien thi canvas Program qua captureStream.
 * open() phai chay trong renderer chinh (child dung chung process -> srcObject zero-copy).
 */
export class ProgramOutputWindow {
  private child: Window | null = null
  private stream: MediaStream | null = null
  private poll: number | null = null
  private idleTimer: number | null = null
  private closedCbs = new Set<() => void>()

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly getDisplays: () => Promise<OutputDisplay[]>,
    private readonly fps = 30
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

    const stream = this.canvas.captureStream(this.fps)
    this.stream = stream
    const video = child.document.getElementById('out') as HTMLVideoElement
    video.srcObject = stream
    void video.play().catch(() => {})

    child.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') child.close()
    })
    child.addEventListener('pagehide', () => this.handleClosed())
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

  private buildDocument(child: Window): void {
    const doc = child.document
    doc.title = 'MTMix - Program Output'
    doc.head.innerHTML = `<meta charset="utf-8"><style>${OUTPUT_DOCUMENT_CSS}</style>`
    doc.body.innerHTML = ''
    const video = doc.createElement('video')
    video.id = 'out'
    video.muted = true
    video.autoplay = true
    video.playsInline = true
    video.disablePictureInPicture = true
    doc.body.appendChild(video)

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
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.child = null
    this.closedCbs.forEach((cb) => cb())
  }
}
