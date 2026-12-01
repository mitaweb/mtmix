import type { InputConfig } from '@shared/types'
import type { ClockTemplate, CountdownTemplate, ExtraInputConfig, ScoreboardTemplate, TickerTemplate, TitleTemplateInput } from '@shared/inputKinds2'
import { StopClock, TimerClock } from './clock'
import type { ExtraSourceDeps } from './deps'
import { FONT_FAMILY } from './draw'
import { countdownTone, formatClock, formatCountdown, formatMinSec, tabularLayout, tickerOffset } from './titleMath'
import type { InputSource, Rect } from './types'

const REF_WIDTH = 1920

function fontOf(weight: number, size: number): string {
  return `${weight} ${size}px ${FONT_FAMILY}`
}

/** Vẽ số có bề rộng đều (tabular-nums) với căn trái/giữa/phải quanh x. Trả về bề rộng. */
function drawTabular(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: 'left' | 'center' | 'right'): number {
  const layout = tabularLayout(text, (ch) => ctx.measureText(ch).width)
  const x0 = align === 'left' ? x : align === 'center' ? x - layout.width / 2 : x - layout.width
  ctx.textAlign = 'left'
  for (const c of layout.chars) ctx.fillText(c.ch, x0 + c.x, y)
  return layout.width
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, radius: number): void {
  ctx.globalAlpha *= 0.92
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.fill()
  ctx.globalAlpha /= 0.92
}

/** Mẫu tiêu đề động: ticker, đồng hồ, đếm ngược, bảng tỉ số. Ngoài phần vẽ để trong suốt (dùng làm overlay). */
export class TitleTemplateSource implements InputSource {
  readonly status = 'ready' as const
  private c: TitleTemplateInput
  private readonly deps: ExtraSourceDeps
  private readonly ticker: StopClock
  private readonly timer: TimerClock
  private finishedReported = false

  constructor(
    readonly id: string,
    config: TitleTemplateInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.deps = deps
    this.ticker = new StopClock(deps.now)
    this.timer = new TimerClock(deps.now, 'down', 0)
    this.applyAll(config)
  }

  /** Đưa các đồng hồ về đúng cấu hình (lúc tạo). */
  private applyAll(c: TitleTemplateInput): void {
    if (c.template === 'ticker') {
      if (c.playing) this.ticker.start()
    } else if (c.template === 'countdown') {
      this.timer.mode = 'down'
      this.timer.baseMs = Math.max(0, c.durationSec) * 1000
      this.timer.reset()
      if (c.running) this.timer.start()
    } else if (c.template === 'scoreboard') {
      this.timer.mode = c.clockMode
      this.timer.baseMs = Math.max(0, c.clockStartSec) * 1000
      this.timer.reset()
      if (c.clockRunning) this.timer.start()
    }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.textBaseline = 'middle'
    const c = this.c
    switch (c.template) {
      case 'ticker':
        this.drawTicker(ctx, rect, c)
        break
      case 'clock':
        this.drawClock(ctx, rect, c)
        break
      case 'countdown':
        this.drawCountdown(ctx, rect, c)
        break
      case 'scoreboard':
        this.drawScoreboard(ctx, rect, c)
        break
    }
    ctx.restore()
  }

  private drawTicker(ctx: CanvasRenderingContext2D, rect: Rect, c: TickerTemplate): void {
    const barH = rect.h * Math.min(0.2, Math.max(0.04, c.barHeight))
    const y = c.position === 'top' ? rect.y : rect.y + rect.h - barH
    if (c.showBar) {
      ctx.globalAlpha *= 0.92
      ctx.fillStyle = c.backgroundColor
      ctx.fillRect(rect.x, y, rect.w, barH)
      ctx.globalAlpha /= 0.92
    }
    if (!c.text) return
    ctx.beginPath()
    ctx.rect(rect.x, y, rect.w, barH)
    ctx.clip()
    ctx.font = fontOf(600, barH * 0.5)
    ctx.fillStyle = c.textColor
    ctx.textAlign = 'left'
    const textW = ctx.measureText(c.text).width
    const speed = c.speedPxPerSec * (rect.w / REF_WIDTH)
    const x = rect.x + tickerOffset(this.ticker.elapsed(), speed, textW, rect.w)
    ctx.fillText(c.text, x, y + barH / 2)
  }

  private drawClock(ctx: CanvasRenderingContext2D, rect: Rect, c: ClockTemplate): void {
    const text = formatClock((this.deps.wallNow ?? Date.now)(), c.format, c.utcOffsetMinutes)
    const size = rect.h * 0.075
    ctx.font = fontOf(700, size)
    const w = tabularLayout(text, (ch) => ctx.measureText(ch).width).width
    const padX = size * 0.6
    const h = size * 1.6
    const x = rect.x + rect.w - rect.w * 0.04 - (w + padX * 2)
    const y = rect.y + rect.h * 0.05
    if (c.showBackground) panel(ctx, x, y, w + padX * 2, h, c.backgroundColor, size * 0.2)
    ctx.fillStyle = c.textColor
    drawTabular(ctx, text, x + padX, y + h / 2, 'left')
  }

  private drawCountdown(ctx: CanvasRenderingContext2D, rect: Rect, c: CountdownTemplate): void {
    const remaining = this.timer.value()
    if (this.timer.finished && c.running && !this.finishedReported) {
      this.finishedReported = true
      this.deps.patchInput?.(this.id, { running: false })
    }
    const tone = countdownTone(remaining, c.warnBelowSec)
    const text = formatCountdown(remaining)
    const size = rect.h * 0.2
    ctx.font = fontOf(700, size)
    const w = tabularLayout(text, (ch) => ctx.measureText(ch).width).width
    const padX = size * 0.45
    const labelH = c.label ? size * 0.35 : 0
    const h = size * 1.5 + labelH
    const x = rect.x + (rect.w - (w + padX * 2)) / 2
    const y = rect.y + (rect.h - h) / 2
    panel(ctx, x, y, w + padX * 2, h, c.backgroundColor, size * 0.12)
    if (c.label) {
      ctx.font = fontOf(500, size * 0.22)
      ctx.fillStyle = '#8A93A6'
      ctx.textAlign = 'center'
      ctx.fillText(c.label, rect.x + rect.w / 2, y + size * 0.3, w + padX * 2 - 8)
    }
    ctx.font = fontOf(700, size)
    ctx.fillStyle = tone === 'normal' ? c.textColor : c.warnColor
    drawTabular(ctx, text, rect.x + rect.w / 2, y + labelH + (h - labelH) / 2, 'center')
  }

  private drawScoreboard(ctx: CanvasRenderingContext2D, rect: Rect, c: ScoreboardTemplate): void {
    const H = rect.h * 0.085
    const W = Math.min(rect.w * 0.62, H * 12.5)
    const x = rect.x + (rect.w - W) / 2
    const y = rect.y + rect.h * 0.04
    panel(ctx, x, y, W, H, c.backgroundColor, H * 0.14)

    const scoreW = H * 1.1
    const centerW = H * 2.6
    const nameW = (W - 2 * scoreW - centerW) / 2
    const cy = y + H / 2

    // Tên đội
    ctx.fillStyle = c.textColor
    ctx.font = fontOf(700, H * 0.36)
    ctx.textAlign = 'center'
    ctx.fillText(c.homeName, x + nameW / 2, cy, nameW - H * 0.2)
    ctx.fillText(c.awayName, x + W - nameW / 2, cy, nameW - H * 0.2)

    // Ô điểm
    ctx.fillStyle = c.accentColor
    ctx.fillRect(x + nameW, y, scoreW, H)
    ctx.fillRect(x + W - nameW - scoreW, y, scoreW, H)
    ctx.fillStyle = '#FFFFFF'
    ctx.font = fontOf(800, H * 0.62)
    drawTabular(ctx, String(c.homeScore), x + nameW + scoreW / 2, cy, 'center')
    drawTabular(ctx, String(c.awayScore), x + W - nameW - scoreW / 2, cy, 'center')

    // Đồng hồ + hiệp
    const midX = x + nameW + scoreW + centerW / 2
    ctx.fillStyle = c.textColor
    ctx.font = fontOf(700, H * 0.42)
    drawTabular(ctx, formatMinSec(this.timer.value(), c.clockMode === 'down' ? 'ceil' : 'floor'), midX, y + H * 0.38, 'center')
    ctx.font = fontOf(500, H * 0.24)
    ctx.fillStyle = '#8A93A6'
    ctx.textAlign = 'center'
    ctx.fillText(c.period, midX, y + H * 0.8, centerW - H * 0.2)
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'titleTemplate' || config.template !== this.c.template) return false
    const prev = this.c
    this.c = config
    switch (config.template) {
      case 'ticker':
        if (config.playing) this.ticker.start()
        else this.ticker.pause()
        break
      case 'countdown': {
        const p = prev as CountdownTemplate
        const base = Math.max(0, config.durationSec) * 1000
        if (config.resetToken !== p.resetToken || base !== this.timer.baseMs) {
          this.timer.baseMs = base
          this.timer.reset()
          this.finishedReported = false
        }
        if (config.running) this.timer.start()
        else this.timer.pause()
        break
      }
      case 'scoreboard': {
        const p = prev as ScoreboardTemplate
        const base = Math.max(0, config.clockStartSec) * 1000
        if (config.clockResetToken !== p.clockResetToken || config.clockMode !== this.timer.mode || base !== this.timer.baseMs) {
          this.timer.mode = config.clockMode
          this.timer.baseMs = base
          this.timer.reset()
        }
        if (config.clockRunning) this.timer.start()
        else this.timer.pause()
        break
      }
      case 'clock':
        break
    }
    return true
  }

  dispose(): void {}
}
