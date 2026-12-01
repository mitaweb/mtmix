import type { InputConfig } from '@shared/types'
import type { ColorBarsInput, ExtraInputConfig } from '@shared/inputKinds2'
import { smpteHdBars, TONE_GAIN, TONE_HZ } from './colorBarsLayout'
import type { InputSource, Rect } from './types'

/**
 * Sọc màu SMPTE HD + tone 1 kHz -20 dBFS tuỳ chọn.
 * AudioContext riêng: Oscillator -> Gain(0,1 | 0) -> MediaStreamAudioDestinationNode.
 * audioSource luôn là stream đích (im lặng khi tắt tone) để kênh mixer không phải tạo lại khi bật/tắt.
 */
export class ColorBarsSource implements InputSource {
  readonly status = 'ready' as const
  private readonly bars = smpteHdBars()
  private ctx: AudioContext | null = null
  private gain: GainNode | null = null
  private osc: OscillatorNode | null = null
  private dest: MediaStreamAudioDestinationNode | null = null

  constructor(
    readonly id: string,
    config: ColorBarsInput
  ) {
    try {
      const ctx = new AudioContext()
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = TONE_HZ
      const gain = ctx.createGain()
      gain.gain.value = config.tone ? TONE_GAIN : 0
      const dest = ctx.createMediaStreamDestination()
      osc.connect(gain).connect(dest)
      osc.start()
      void ctx.resume().catch(() => undefined)
      this.ctx = ctx
      this.osc = osc
      this.gain = gain
      this.dest = dest
    } catch {
      /* không có WebAudio: chỉ hình */
    }
  }

  get audioSource(): MediaStream | null {
    return this.dest ? this.dest.stream : null
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    for (const b of this.bars) {
      ctx.fillStyle = b.color
      // Mở rộng 0,5 px để không hở đường chỉ giữa các ô khi làm tròn.
      ctx.fillRect(rect.x + b.x * rect.w, rect.y + b.y * rect.h, b.w * rect.w + 0.5, b.h * rect.h + 0.5)
    }
    ctx.restore()
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'colorBars') return false
    if (this.gain && this.ctx) this.gain.gain.setTargetAtTime(config.tone ? TONE_GAIN : 0, this.ctx.currentTime, 0.01)
    return true
  }

  dispose(): void {
    try {
      this.osc?.stop()
    } catch {
      /* đã dừng */
    }
    void this.ctx?.close().catch(() => undefined)
    this.ctx = null
    this.dest = null
  }
}
