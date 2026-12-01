import type { InputConfig } from '@shared/types'
import type { ExtraInputConfig, PhotosInput } from '@shared/inputKinds2'
import { toFileUrl } from '@shared/fileUrl'
import { StopClock, type Now } from './clock'
import type { ExtraSourceDeps } from './deps'
import { drawMessage, fitContain } from './draw'
import { makeOrder } from './playlist'
import { skipElapsedMs, slideshowFrame } from './slideshow'
import type { InputSource, Rect, SourceStatus } from './types'

interface Slot {
  img: HTMLImageElement
  ok: boolean
  failed: boolean
}

/** Ảnh trình chiếu: đổi ảnh theo chu kỳ, crossfade, nạp trước ảnh kế (giữ tối đa vài ảnh trong bộ nhớ). */
export class PhotosSource implements InputSource {
  private c: PhotosInput
  private readonly paths: string[]
  private readonly order: number[]
  private readonly clock: StopClock
  private readonly slots = new Map<number, Slot>()

  constructor(
    readonly id: string,
    config: PhotosInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.paths = config.paths.slice()
    this.order = makeOrder(this.paths.length, config.shuffle, deps.rng)
    const now: Now | undefined = deps.now
    this.clock = new StopClock(now)
    if (config.playing) this.clock.start()
  }

  get status(): SourceStatus {
    if (this.paths.length === 0) return 'error'
    const cur = this.slots.get(this.order[0])
    return cur?.failed ? 'error' : 'ready'
  }

  private slot(pos: number): Slot | null {
    const n = this.paths.length
    if (n === 0 || pos < 0) return null
    const item = this.order[pos % n]
    let s = this.slots.get(item)
    if (!s) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      s = { img, ok: false, failed: false }
      const slot = s
      img.onload = () => {
        slot.ok = true
      }
      img.onerror = () => {
        slot.failed = true
      }
      img.src = toFileUrl(this.paths[item])
      this.slots.set(item, s)
    }
    return s
  }

  private evict(keep: number[]): void {
    const n = this.paths.length
    const keepItems = new Set(keep.filter((p) => p >= 0).map((p) => this.order[p % n]))
    for (const [item, s] of this.slots) {
      if (keepItems.has(item)) continue
      s.img.onload = null
      s.img.onerror = null
      s.img.removeAttribute('src')
      this.slots.delete(item)
    }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const n = this.paths.length
    if (n === 0) {
      drawMessage(ctx, rect, 'Chưa có ảnh', alpha, 'error')
      return
    }
    const f = slideshowFrame(this.clock.elapsed(), n, this.c.intervalSec * 1000, this.c.fadeSec * 1000, this.c.loop)
    const cur = this.slot(f.index)
    const nextPos = f.next ?? (f.index + 1 < n || this.c.loop ? (f.index + 1) % n : -1)
    const nxt = f.next !== null ? this.slot(f.next) : nextPos >= 0 ? this.slot(nextPos) : null // nạp trước
    this.evict([f.index, nextPos])

    if (!cur || cur.failed) {
      drawMessage(ctx, rect, 'Không mở được ảnh', alpha, 'error')
      return
    }
    if (!cur.ok) {
      drawMessage(ctx, rect, 'Đang tải…', alpha, 'info')
      return
    }
    this.paint(ctx, rect, cur.img, alpha)
    if (f.next !== null && nxt?.ok && f.fade > 0) this.paint(ctx, rect, nxt.img, alpha * f.fade)
  }

  private paint(ctx: CanvasRenderingContext2D, rect: Rect, img: HTMLImageElement, alpha: number): void {
    const r = fitContain(img.naturalWidth, img.naturalHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(img, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'photos') return false
    if (config.shuffle !== this.c.shuffle || config.paths.length !== this.paths.length || config.paths.some((p, i) => p !== this.paths[i])) return false
    const prev = this.c
    this.c = config
    if (config.restartToken !== prev.restartToken) this.clock.reset(config.playing)
    else if (config.cmdToken !== prev.cmdToken) {
      this.clock.seek(skipElapsedMs(this.clock.elapsed(), this.paths.length, config.intervalSec * 1000, config.loop, config.cmd === 'prev' ? -1 : 1))
    }
    else if (config.playing !== prev.playing) {
      if (config.playing) this.clock.start()
      else this.clock.pause()
    }
    return true
  }

  dispose(): void {
    this.evict([])
  }
}
