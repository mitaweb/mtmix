import type { InputConfig } from '@shared/types'
import type { InputSource, Rect } from './types'

export class ColorSource implements InputSource {
  readonly status = 'ready' as const
  private rev = 0
  private color: string

  constructor(
    readonly id: string,
    config: Extract<InputConfig, { kind: 'color' }>
  ) {
    this.color = config.color
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.fillStyle = this.color
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    ctx.restore()
  }

  revision(): number {
    return this.rev
  }

  update(config: InputConfig): boolean {
    if (config.kind !== 'color') return false
    this.rev++
    this.color = config.color
    return true
  }

  dispose(): void {}
}
