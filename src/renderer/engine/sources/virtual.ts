import type { InputConfig } from '@shared/types'
import type { ExtraInputConfig, VirtualInput } from '@shared/inputKinds2'
import type { ExtraSourceDeps } from './deps'
import { drawMessage } from './draw'
import type { InputSource, Rect, SourceStatus } from './types'
import { viewWindow, virtualMapping } from './virtualCrop'

/**
 * Input ảo: phản chiếu input khác (resolveSource) với crop riêng, zoom/pan và lật. Không có âm thanh.
 * Vẽ input gốc vào một rect phóng to + clip, nên không cần canvas phụ và vẫn sắc nét khi zoom.
 */
export class VirtualSource implements InputSource {
  private c: VirtualInput
  private drawing = false

  constructor(
    readonly id: string,
    config: VirtualInput,
    private readonly deps: ExtraSourceDeps = {}
  ) {
    this.c = config
  }

  private target(): InputSource | null {
    const tid = this.c.targetId
    if (!tid || tid === this.id) return null
    return this.deps.resolveSource?.(tid) ?? null
  }

  get status(): SourceStatus {
    return this.target() ? 'ready' : 'loading'
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const t = this.target()
    // drawing: chặn vòng lặp khi hai input ảo trỏ vào nhau.
    if (!t || this.drawing) {
      drawMessage(ctx, rect, this.drawing ? 'Vòng lặp input ảo' : 'Chưa chọn input gốc', alpha, this.drawing ? 'error' : 'info')
      return
    }
    const c = this.c
    const win = viewWindow(c.crop, c.zoom, c.panX, c.panY)
    const m = virtualMapping(rect, win)
    this.drawing = true
    try {
      ctx.save()
      ctx.beginPath()
      ctx.rect(m.dest.x, m.dest.y, m.dest.w, m.dest.h)
      ctx.clip()
      if (c.flipH || c.flipV) {
        const cx = m.dest.x + m.dest.w / 2
        const cy = m.dest.y + m.dest.h / 2
        ctx.translate(cx, cy)
        ctx.scale(c.flipH ? -1 : 1, c.flipV ? -1 : 1)
        ctx.translate(-cx, -cy)
      }
      t.draw(ctx, m.target, alpha)
    } finally {
      ctx.restore()
      this.drawing = false
    }
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'virtual') return false
    this.c = config
    return true
  }

  dispose(): void {}
}
