import type { InputConfig } from '@shared/types'
import { toFileUrl } from '@shared/fileUrl'
import type { ExtraSourceDeps } from './deps'
import { drawMessage, fitContain } from './draw'
import type { InputSource, Rect, SourceStatus } from './types'

type VideoConfig = Extract<InputConfig, { kind: 'video' }>

/**
 * Video file. Phần tử <video> giữ `muted` cho tới khi AudioMixer nối createMediaElementSource
 * (onAudioRouted); sau đó tiếng chỉ đi qua mixer, không bao giờ ra loa trực tiếp.
 */
export class VideoSource implements InputSource {
  status: SourceStatus = 'loading'
  readonly video = document.createElement('video')
  private path: string
  private restartToken: number
  private playing: boolean

  constructor(
    readonly id: string,
    config: VideoConfig,
    private readonly deps: ExtraSourceDeps = {}
  ) {
    this.path = config.path
    this.restartToken = config.restartToken
    this.playing = config.playing
    const v = this.video
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.loop = config.loop
    v.onloadeddata = () => {
      this.status = 'ready'
    }
    v.onerror = () => {
      this.status = 'error'
    }
    // Hết video (không lặp): đứng ở khung cuối, nút trên ô input quay về "Phát".
    v.onended = () => {
      this.playing = false
      this.deps.patchInput?.(this.id, { playing: false })
    }
    if (this.path) {
      v.src = toFileUrl(this.path)
      if (this.playing) void v.play().catch(() => undefined)
    } else {
      this.status = 'error'
    }
  }

  /** Số giây còn lại; null khi chưa biết thời lượng. */
  get remainingSec(): number | null {
    const v = this.video
    return Number.isFinite(v.duration) && v.duration > 0 ? Math.max(0, v.duration - v.currentTime) : null
  }

  get audioSource(): HTMLMediaElement | null {
    return this.path ? this.video : null
  }

  onAudioRouted(): void {
    this.video.muted = false
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const v = this.video
    if (this.status !== 'ready' || v.videoWidth === 0) {
      drawMessage(ctx, rect, this.status === 'error' ? 'Không mở được video' : 'Đang tải…', alpha, this.status === 'error' ? 'error' : 'info')
      return
    }
    const r = fitContain(v.videoWidth, v.videoHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(v, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig): boolean {
    if (config.kind !== 'video' || config.path !== this.path) return false
    const v = this.video
    v.loop = config.loop
    if (config.restartToken !== this.restartToken) {
      this.restartToken = config.restartToken
      v.currentTime = 0
      this.playing = true
      void v.play().catch(() => undefined)
    } else if (config.playing !== this.playing) {
      this.playing = config.playing
      if (config.playing) void v.play().catch(() => undefined)
      else v.pause()
    }
    return true
  }

  dispose(): void {
    const v = this.video
    v.onloadeddata = null
    v.onerror = null
    v.onended = null
    v.pause()
    v.removeAttribute('src')
    v.load()
  }
}
