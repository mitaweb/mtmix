import type { InputConfig } from '@shared/types'
import { pptMode, type PowerPointInput } from '@shared/remoteInputs'
import { isShowActive, type PptLiveState } from '@shared/pptLive'
import { drawMessage, fitContain } from '../draw'
import type { InputSource, Rect, SourceStatus } from '../types'
import { pptFileKey } from './configKeys'
import { FrameSurface, decodeJpeg } from './frameSurface'
import { getPptLiveState, pptLiveStop, subscribePptFrames, subscribePptLive } from './pptLiveBus'

/**
 * Input PowerPoint trình chiếu thật: PowerPoint chạy slideshow ở cửa sổ riêng (main điều khiển qua COM và quay cửa sổ đó bằng
 * ffmpeg gfxcapture -> JPEG). Ở đây giải mã khung mới nhất và vẽ letterbox. Hiệu ứng, chuyển cảnh, video/GIF trong slide
 * do chính PowerPoint dựng nên giữ nguyên. Không tự chiếu khi tạo source (mở dự án không bật PowerPoint).
 * gfxcapture chỉ phát khung khi nội dung đổi: ta giữ khung cuối cho tới khi có khung kế.
 */
export class PowerPointLiveSource implements InputSource {
  readonly audioSource = null
  private config: PowerPointInput
  private state: PptLiveState | undefined
  private readonly surface = new FrameSurface()
  private decoding = false
  private pending: Uint8Array | null = null
  private disposed = false
  /** Tăng mỗi khi khung hình hoặc trạng thái (thông báo) đổi. */
  private rev = 0
  private readonly unsubs: Array<() => void>

  constructor(
    readonly id: string,
    config: PowerPointInput
  ) {
    this.config = config
    this.state = getPptLiveState(id)
    this.unsubs = [
      subscribePptLive(id, () => this.onState(getPptLiveState(id))),
      subscribePptFrames(id, (jpeg) => this.onFrame(jpeg))
    ]
  }

  get status(): SourceStatus {
    if (this.state?.state === 'error') return 'error'
    return this.surface.canvas && isShowActive(this.state) ? 'ready' : 'loading'
  }

  private onState(s: PptLiveState | undefined): void {
    this.state = s
    this.rev++
    if (!isShowActive(s)) this.clearFrame()
  }

  private clearFrame(): void {
    this.pending = null
    this.surface.clear()
  }

  /** Chỉ giữ khung mới nhất: đang giải mã khung cũ thì khung đến sau thay thế khung chờ. */
  private onFrame(jpeg: Uint8Array): void {
    if (this.disposed || !isShowActive(this.state)) return
    if (this.decoding) {
      this.pending = jpeg
      return
    }
    void this.decode(jpeg)
  }

  private async decode(jpeg: Uint8Array): Promise<void> {
    this.decoding = true
    try {
      const frame = await decodeJpeg(jpeg)
      try {
        if (!this.disposed && isShowActive(this.state)) {
          this.surface.put(frame)
          this.rev++
        }
      } finally {
        frame.close()
      }
    } catch {
      // khung hỏng: bỏ qua, giữ khung trước
    }
    this.decoding = false
    const next = this.pending
    this.pending = null
    if (next && !this.disposed) void this.decode(next)
  }

  private message(): { text: string; tone: 'info' | 'error' } {
    const s = this.state
    if (!this.config.path) return { text: 'Chưa chọn tệp PowerPoint', tone: 'error' }
    if (s?.state === 'error') return { text: s.error ?? 'Lỗi PowerPoint', tone: 'error' }
    if (s?.error && !isShowActive(s)) return { text: s.error, tone: 'error' }
    if (s?.state === 'opening') return { text: 'Đang mở PowerPoint…', tone: 'info' }
    if (isShowActive(s)) return { text: 'Đang kết nối cửa sổ trình chiếu…', tone: 'info' }
    return { text: 'Chưa trình chiếu. Bấm nút Trình chiếu trên ô input.', tone: 'info' }
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const frame = this.surface.canvas
    if (!frame || !isShowActive(this.state)) {
      const m = this.message()
      return drawMessage(ctx, rect, m.text, alpha, m.tone)
    }
    const r = fitContain(frame.width, frame.height, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.fillStyle = '#000'
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    ctx.drawImage(frame, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  revision(): number {
    return this.rev
  }

  update(config: InputConfig): boolean {
    const c = config as unknown as PowerPointInput
    if (c.kind !== 'powerpoint' || pptMode(c) !== 'live' || pptFileKey(c) !== pptFileKey(this.config)) return false
    this.config = c
    return true
  }

  dispose(): void {
    this.disposed = true
    this.unsubs.forEach((u) => u())
    this.clearFrame()
    // Input bị xoá / đổi tệp / đổi chế độ: kết thúc trình chiếu và đóng PowerPoint của ta.
    pptLiveStop(this.id)
  }
}
