import type { InputConfig } from '@shared/types'
import type { PowerPointInput } from '@shared/remoteInputs'
import { toFileUrl } from '@shared/fileUrl'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { pptFileKey } from './configKeys'
import { loadSlides } from './pptCache'
import { clampSlide, crossfadeProgress } from './slides'

const ready = (img: HTMLImageElement | null | undefined): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0

/**
 * Input PowerPoint (slide tĩnh): main xuất slide ra PNG, ở đây hiện slide `config.slide` với crossfade.
 * Điều hướng đổi `slide` qua store (updateInput) → update() áp tại chỗ.
 */
export class PowerPointSource implements InputSource {
  readonly audioSource = null
  private config: PowerPointInput
  private slides: string[] = []
  private error: string | null = null
  private loadingSlides = true
  private index: number
  private cur: HTMLImageElement | null = null
  private prev: HTMLImageElement | null = null
  private fadeStart = 0
  private readonly images = new Map<number, HTMLImageElement>()
  private disposed = false

  constructor(
    readonly id: string,
    config: PowerPointInput
  ) {
    this.config = config
    this.index = config.slide
    if (!config.path) {
      this.loadingSlides = false
      this.error = 'Chưa chọn tệp PowerPoint'
      return
    }
    void loadSlides(config.path).then((r) => {
      if (this.disposed) return
      this.loadingSlides = false
      if (!r.ok) {
        this.error = r.error ?? 'Không xuất được slide.'
        return
      }
      this.slides = r.slides
      this.show(this.config.slide, true)
    })
  }

  get slideCount(): number {
    return this.slides.length
  }

  get status(): SourceStatus {
    if (this.error) return 'error'
    return ready(this.cur) ? 'ready' : 'loading'
  }

  private image(i: number): HTMLImageElement {
    let img = this.images.get(i)
    if (!img) {
      img = new Image()
      img.decoding = 'async'
      img.src = toFileUrl(this.slides[i])
      this.images.set(i, img)
    }
    return img
  }

  private show(requested: number, initial = false): void {
    if (this.slides.length === 0) return
    const i = clampSlide(requested, this.slides.length)
    if (!initial && i === this.index && this.cur) return
    this.index = i
    const next = this.image(i)
    // Giữ slide cũ làm nền crossfade (nếu đang fade dở thì lấy slide hiện tại làm nền).
    if (ready(this.cur) && this.cur !== next) this.prev = this.cur
    this.cur = next
    this.fadeStart = 0 // bắt đầu fade khi ảnh mới thực sự vẽ được
    // Tải sẵn slide kế bên để chuyển mượt.
    if (i + 1 < this.slides.length) this.image(i + 1)
    if (i > 0) this.image(i - 1)
  }

  private drawImg(ctx: CanvasRenderingContext2D, img: HTMLImageElement, rect: Rect, a: number): void {
    const r = fitContain(img.naturalWidth, img.naturalHeight, rect)
    ctx.save()
    ctx.globalAlpha *= a
    ctx.drawImage(img, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    if (this.error) return drawMessage(ctx, rect, this.error, alpha, 'error')
    const cur = this.cur
    if (!ready(cur)) {
      if (ready(this.prev)) return this.drawImg(ctx, this.prev, rect, alpha) // giữ slide cũ tới khi slide mới giải mã xong
      return drawMessage(ctx, rect, this.loadingSlides ? 'Đang xuất slide từ PowerPoint…' : 'Đang tải slide…', alpha, 'info')
    }
    const now = performance.now()
    if (this.fadeStart === 0) this.fadeStart = now
    const p = ready(this.prev) ? crossfadeProgress(now - this.fadeStart, this.config.fadeMs) : 1
    if (p < 1 && this.prev) {
      this.drawImg(ctx, this.prev, rect, alpha)
      this.drawImg(ctx, cur, rect, alpha * p)
    } else {
      this.prev = null
      this.drawImg(ctx, cur, rect, alpha)
    }
  }

  update(config: InputConfig): boolean {
    const c = config as unknown as PowerPointInput
    if (c.kind !== 'powerpoint' || pptFileKey(c) !== pptFileKey(this.config)) return false
    this.config = c
    if (this.slides.length > 0 && clampSlide(c.slide, this.slides.length) !== this.index) this.show(c.slide)
    return true
  }

  dispose(): void {
    this.disposed = true
    for (const img of this.images.values()) img.removeAttribute('src')
    this.images.clear()
    this.cur = this.prev = null
  }
}
