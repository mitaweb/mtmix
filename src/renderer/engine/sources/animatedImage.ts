import type { InputConfig } from '@shared/types'
import type { AnimatedImageInput, ExtraInputConfig } from '@shared/inputKinds2'
import { toFileUrl } from '@shared/fileUrl'
import { buildTimeline, frameAtTime, sequenceDurations, type FrameTimeline } from './animation'
import { StopClock } from './clock'
import type { ExtraSourceDeps } from './deps'
import { drawMessage, fitContain } from './draw'
import type { InputSource, Rect, SourceStatus } from './types'

const MAX_FRAMES = 1500
/** Ngân sách bộ nhớ cho bitmap đã giải mã (RGBA). */
const MAX_DECODED_BYTES = 400 * 1024 * 1024
/** Chuỗi ảnh: số khung nạp trước / giữ lại quanh khung hiện tại. */
const SEQ_AHEAD = 8
const SEQ_BEHIND = 2

const MIME: Record<string, string> = { gif: 'image/gif', png: 'image/png', apng: 'image/apng', webp: 'image/webp', avif: 'image/avif' }

function mimeOf(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return MIME[ext] ?? 'image/gif'
}

type Frame = ImageBitmap | HTMLImageElement

/**
 * GIF/APNG/WebP động (ImageDecoder của WebCodecs, tôn trọng thời lượng từng khung)
 * hoặc chuỗi ảnh PNG theo thứ tự ở fps cố định (nạp cuốn chiếu để không giữ hết trong RAM).
 */
export class AnimatedImageSource implements InputSource {
  status: SourceStatus = 'loading'
  private c: AnimatedImageInput
  private readonly clock: StopClock
  private timeline: FrameTimeline = { ends: [], total: 0 }
  private bitmaps: ImageBitmap[] = []
  private staticImg: HTMLImageElement | null = null
  private readonly seq = new Map<number, { img: HTMLImageElement; ok: boolean }>()
  private lastGood: Frame | null = null
  private disposed = false
  private note = ''

  constructor(
    readonly id: string,
    config: AnimatedImageInput,
    deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.clock = new StopClock(deps.now)
    if (config.mode === 'sequence') {
      this.timeline = buildTimeline(sequenceDurations(config.paths.length, config.fps))
      this.status = config.paths.length > 0 ? 'ready' : 'error'
      this.note = 'Chưa có ảnh'
      if (config.playing) this.clock.start()
    } else if (config.path) {
      void this.loadAnimated(config.path)
    } else {
      this.status = 'error'
      this.note = 'Chưa chọn tệp'
    }
  }

  private async loadAnimated(path: string): Promise<void> {
    const url = toFileUrl(path)
    try {
      if (typeof ImageDecoder === 'undefined') throw new Error('no ImageDecoder')
      const data = await (await fetch(url)).arrayBuffer()
      if (this.disposed) return
      const type = mimeOf(path)
      if (!(await ImageDecoder.isTypeSupported(type))) throw new Error('unsupported')
      const dec = new ImageDecoder({ data, type })
      await dec.tracks.ready
      const track = dec.tracks.selectedTrack
      const count = Math.min(track?.frameCount ?? 1, MAX_FRAMES)
      const durs: number[] = []
      const bitmaps: ImageBitmap[] = []
      let bytes = 0
      for (let i = 0; i < count; i++) {
        const { image } = await dec.decode({ frameIndex: i, completeFramesOnly: true })
        bytes += image.displayWidth * image.displayHeight * 4
        durs.push((image.duration ?? 0) / 1000)
        bitmaps.push(await createImageBitmap(image))
        image.close()
        if (this.disposed) {
          bitmaps.forEach((b) => b.close())
          return
        }
        if (bytes > MAX_DECODED_BYTES) break // cắt bớt: giữ phần đã giải mã
      }
      dec.close()
      this.bitmaps = bitmaps
      this.timeline = buildTimeline(durs)
      this.clock.reset(this.c.playing)
      this.status = 'ready'
    } catch {
      // Không có ImageDecoder / định dạng không hỗ trợ: hiện khung đầu của <img>.
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        this.status = 'ready'
      }
      img.onerror = () => {
        this.status = 'error'
        this.note = 'Không mở được tệp'
      }
      img.src = url
      this.staticImg = img
    }
  }

  private seqFrame(i: number): HTMLImageElement | null {
    const paths = this.c.paths
    let s = this.seq.get(i)
    if (!s) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      const slot = { img, ok: false }
      img.onload = () => {
        slot.ok = true
      }
      img.src = toFileUrl(paths[i])
      s = slot
      this.seq.set(i, s)
    }
    return s.ok ? s.img : null
  }

  private currentFrame(): Frame | null {
    if (this.c.mode === 'sequence') {
      const n = this.c.paths.length
      const i = frameAtTime(this.timeline, this.clock.elapsed(), this.c.loop)
      if (i < 0) return null
      for (let k = 1; k <= SEQ_AHEAD; k++) {
        const j = i + k
        if (j < n) this.seqFrame(j)
        else if (this.c.loop) this.seqFrame(j % n)
      }
      const frame = this.seqFrame(i)
      for (const [idx, s] of this.seq) {
        const d = (idx - i + n) % n
        if (d <= SEQ_AHEAD || n - d <= SEQ_BEHIND) continue
        s.img.onload = null
        s.img.removeAttribute('src')
        this.seq.delete(idx)
      }
      return frame
    }
    if (this.bitmaps.length > 0) {
      const i = frameAtTime(this.timeline, this.clock.elapsed(), this.c.loop)
      return this.bitmaps[Math.max(0, Math.min(this.bitmaps.length - 1, i))]
    }
    return this.staticImg && this.staticImg.complete && this.staticImg.naturalWidth > 0 ? this.staticImg : null
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    if (this.status === 'error') {
      drawMessage(ctx, rect, this.note || 'Không mở được tệp', alpha, 'error')
      return
    }
    const f = this.currentFrame() ?? this.lastGood
    if (!f) {
      drawMessage(ctx, rect, 'Đang tải…', alpha, 'info')
      return
    }
    this.lastGood = f
    const w = f instanceof HTMLImageElement ? f.naturalWidth : f.width
    const h = f instanceof HTMLImageElement ? f.naturalHeight : f.height
    const r = fitContain(w, h, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(f, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'animatedImage' || config.mode !== this.c.mode) return false
    if (config.mode === 'animated' && config.path !== this.c.path) return false
    if (config.mode === 'sequence' && (config.paths.length !== this.c.paths.length || config.paths.some((p, i) => p !== this.c.paths[i]))) return false
    const prev = this.c
    this.c = config
    if (config.mode === 'sequence' && config.fps !== prev.fps) {
      // Giữ vị trí tương đối khi đổi fps.
      this.timeline = buildTimeline(sequenceDurations(config.paths.length, config.fps))
    }
    if (config.restartToken !== prev.restartToken) this.clock.reset(config.playing)
    else if (config.playing !== prev.playing) {
      if (config.playing) this.clock.start()
      else this.clock.pause()
    }
    return true
  }

  dispose(): void {
    this.disposed = true
    this.bitmaps.forEach((b) => b.close())
    this.bitmaps = []
    for (const s of this.seq.values()) {
      s.img.onload = null
      s.img.removeAttribute('src')
    }
    this.seq.clear()
    this.staticImg?.removeAttribute('src')
    this.lastGood = null
  }
}
