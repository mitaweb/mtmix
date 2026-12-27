import type { InputConfig } from '@shared/types'
import { toFileUrl } from '@shared/fileUrl'
import { drawMessage, fitContain } from './draw'
import type { InputSource, Rect, SourceStatus } from './types'

export class ImageSource implements InputSource {
  status: SourceStatus = 'loading'
  private img = new Image()
  private path: string

  constructor(
    readonly id: string,
    config: Extract<InputConfig, { kind: 'image' }>
  ) {
    this.path = config.path
    this.img.crossOrigin = 'anonymous'
    this.img.onload = () => {
      this.status = 'ready'
    }
    this.img.onerror = () => {
      this.status = 'error'
    }
    if (this.path) this.img.src = toFileUrl(this.path)
    else this.status = 'error'
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    if (this.status !== 'ready') {
      drawMessage(ctx, rect, this.status === 'error' ? 'Không mở được hình' : 'Đang tải…', alpha, this.status === 'error' ? 'error' : 'info')
      return
    }
    const r = fitContain(this.img.naturalWidth, this.img.naturalHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(this.img, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  revision(): number {
    return 0 // đổi tệp thì tạo source mới; đang tải / lỗi đã nằm trong status
  }

  update(config: InputConfig): boolean {
    return config.kind === 'image' && config.path === this.path
  }

  dispose(): void {
    this.img.onload = null
    this.img.onerror = null
    this.img.removeAttribute('src')
  }
}
