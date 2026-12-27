import type { InputConfig } from '@shared/types'
import { FONT_FAMILY } from './draw'
import type { InputSource, Rect } from './types'

type TitleConfig = Extract<InputConfig, { kind: 'title' }>

/** Chữ / lower-third vẽ bằng canvas. Phần ngoài thanh chữ để trong suốt (dùng làm overlay). */
export class TitleSource implements InputSource {
  readonly status = 'ready' as const
  private rev = 0
  private c: TitleConfig

  constructor(
    readonly id: string,
    config: TitleConfig
  ) {
    this.c = config
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const c = this.c
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.textBaseline = 'alphabetic'

    const titleSize = rect.h * (c.layout === 'center' ? 0.1 : 0.058)
    const subSize = titleSize * 0.55
    const titleFont = `700 ${titleSize}px ${FONT_FAMILY}`
    const subFont = `400 ${subSize}px ${FONT_FAMILY}`

    if (c.layout === 'center') {
      ctx.fillStyle = c.backgroundColor
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
      const cx = rect.x + rect.w / 2
      const cy = rect.y + rect.h / 2
      ctx.textAlign = 'center'
      ctx.fillStyle = c.textColor
      ctx.font = titleFont
      ctx.fillText(c.title, cx, c.subtitle ? cy : cy + titleSize * 0.35, rect.w * 0.86)
      if (c.subtitle) {
        ctx.fillStyle = c.textColor
        ctx.globalAlpha *= 0.75
        ctx.font = subFont
        ctx.fillText(c.subtitle, cx, cy + titleSize * 0.95, rect.w * 0.86)
      }
      ctx.restore()
      return
    }

    // lower-third
    const padX = rect.h * 0.03
    const padY = rect.h * 0.022
    const accentW = rect.h * 0.008
    ctx.font = titleFont
    const titleW = ctx.measureText(c.title).width
    ctx.font = subFont
    const subW = c.subtitle ? ctx.measureText(c.subtitle).width : 0
    const textW = Math.min(Math.max(titleW, subW), rect.w * 0.8)
    const barW = textW + padX * 2 + accentW
    const barH = titleSize + (c.subtitle ? subSize * 1.35 : 0) + padY * 2
    const x = rect.x + rect.w * 0.05
    const y = rect.y + rect.h * 0.82 - barH

    ctx.globalAlpha *= 0.92
    ctx.fillStyle = c.backgroundColor
    ctx.fillRect(x, y, barW, barH)
    ctx.globalAlpha /= 0.92
    ctx.fillStyle = c.accentColor
    ctx.fillRect(x, y, accentW, barH)

    ctx.textAlign = 'left'
    const tx = x + accentW + padX
    ctx.fillStyle = c.textColor
    ctx.font = titleFont
    ctx.fillText(c.title, tx, y + padY + titleSize * 0.82, textW)
    if (c.subtitle) {
      ctx.globalAlpha *= 0.8
      ctx.font = subFont
      ctx.fillText(c.subtitle, tx, y + padY + titleSize + subSize * 0.95, textW)
    }
    ctx.restore()
  }

  revision(): number {
    return this.rev
  }

  update(config: InputConfig): boolean {
    if (config.kind !== 'title') return false
    this.rev++
    this.c = config
    return true
  }

  dispose(): void {}
}
