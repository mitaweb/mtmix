import type { InputConfig } from '@shared/types'
import { videoRevision } from '../stillness'
import { drawMessage, fitContain } from './draw'
import type { InputSource, Rect, SourceStatus } from './types'

type CameraConfig = Extract<InputConfig, { kind: 'camera' }>
type ScreenConfig = Extract<InputConfig, { kind: 'screen' }>

/** Nền chung cho camera / màn hình: một MediaStream video gắn vào <video> ẩn. */
abstract class StreamSource implements InputSource {
  status: SourceStatus = 'loading'
  readonly video = document.createElement('video')
  protected stream: MediaStream | null = null

  /** Stream có audio track (camera + micro, màn hình + tiếng hệ thống) thì mixer nhận; không thì null. */
  get audioSource(): MediaStream | null {
    return this.stream && this.stream.getAudioTracks().length > 0 ? this.stream : null
  }
  private disposed = false
  private errorText = 'Đang mở…'

  constructor(readonly id: string) {
    this.video.muted = true
    this.video.playsInline = true
  }

  protected abstract constraints(): MediaStreamConstraints | null
  abstract update(config: InputConfig): boolean

  /** Gọi từ constructor lớp con sau khi đã có cấu hình. */
  protected async open(): Promise<void> {
    const constraints = this.constraints()
    if (!constraints) {
      this.fail('Chưa chọn nguồn')
      return
    }
    try {
      const stream = await this.getStream(constraints)
      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      this.video.srcObject = stream
      await this.video.play()
      this.status = 'ready'
    } catch (e) {
      this.fail(e instanceof Error && e.name === 'NotAllowedError' ? 'Bị chặn quyền truy cập' : 'Không mở được nguồn')
    }
  }

  /** Lớp con có thể ghi đè (màn hình: thử kèm tiếng hệ thống, lỗi thì lấy hình thôi). */
  protected getStream(constraints: MediaStreamConstraints): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia(constraints)
  }

  private fail(text: string): void {
    this.errorText = text
    this.status = 'error'
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const v = this.video
    if (this.status !== 'ready' || v.videoWidth === 0) {
      drawMessage(ctx, rect, this.status === 'error' ? this.errorText : 'Đang mở…', alpha, this.status === 'error' ? 'error' : 'info')
      return
    }
    const r = fitContain(v.videoWidth, v.videoHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(v, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  revision(): string | null {
    return videoRevision(this.video)
  }

  dispose(): void {
    this.disposed = true
    this.stream?.getTracks().forEach((t) => t.stop())
    this.video.srcObject = null
  }
}

export class CameraSource extends StreamSource {
  private videoDeviceId: string | null
  private audioDeviceId: string | null

  constructor(id: string, config: CameraConfig) {
    super(id)
    this.videoDeviceId = config.videoDeviceId
    this.audioDeviceId = config.audioDeviceId
    void this.open()
  }

  protected constraints(): MediaStreamConstraints {
    return {
      // Micro đi qua AudioMixer; tắt xử lý của trình duyệt để mixer toàn quyền gain.
      audio: this.audioDeviceId
        ? { deviceId: { exact: this.audioDeviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : false,
      video: {
        ...(this.videoDeviceId ? { deviceId: { exact: this.videoDeviceId } } : {}),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      }
    }
  }

  update(config: InputConfig): boolean {
    return (
      config.kind === 'camera' && config.videoDeviceId === this.videoDeviceId && config.audioDeviceId === this.audioDeviceId
    )
  }
}

export class ScreenSource extends StreamSource {
  private sourceId: string | null

  constructor(id: string, config: ScreenConfig) {
    super(id)
    this.sourceId = config.sourceId
    void this.open()
  }

  protected constraints(): MediaStreamConstraints | null {
    if (!this.sourceId) return null
    // Ràng buộc kiểu Chromium/Electron cho desktopCapturer (không có trong lib.dom).
    // Tiếng hệ thống (loopback) chỉ có với nguồn "screen:"; cửa sổ thì chỉ lấy hình.
    const desktop = { chromeMediaSource: 'desktop', chromeMediaSourceId: this.sourceId }
    return {
      audio: this.sourceId.startsWith('screen:') ? { mandatory: { chromeMediaSource: 'desktop' } } : false,
      video: { mandatory: { ...desktop, maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } }
    } as unknown as MediaStreamConstraints
  }

  protected async getStream(constraints: MediaStreamConstraints): Promise<MediaStream> {
    try {
      return await super.getStream(constraints)
    } catch (e) {
      if (!constraints.audio) throw e
      // Không lấy được tiếng hệ thống: vẫn lấy hình.
      return super.getStream({ ...constraints, audio: false })
    }
  }

  update(config: InputConfig): boolean {
    return config.kind === 'screen' && config.sourceId === this.sourceId
  }
}
