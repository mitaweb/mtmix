import type { InputConfig } from '@shared/types'
import type { ExtraInputConfig, ListInput } from '@shared/inputKinds2'
import { toFileUrl } from '@shared/fileUrl'
import { baseName, drawAudioCard } from './audioCard'
import type { ExtraSourceDeps } from './deps'
import { drawMessage, fitContain } from './draw'
import { PlaylistCursor } from './playlist'
import { MediaTransport } from './mediaTransport'
import type { InputSource, Rect, SeekableSource, SourceStatus, TimelineInfo } from './types'

/**
 * Danh sách phát: một phần tử <video> dùng lại cho mọi mục (nạp src mới khi chuyển).
 * Tệp chỉ có tiếng (mp3...) hiện thẻ âm thanh thay vì hình.
 * Chuyển mục tự động ghi ngược `index` (và `playing` khi hết danh sách) qua deps.patchInput.
 */
export class ListSource implements InputSource, SeekableSource {
  status: SourceStatus = 'loading'
  readonly video = document.createElement('video')
  private paths: string[]
  private cursor: PlaylistCursor
  private c: ListInput
  private errorStreak = 0
  private shown = -1
  private disposed = false
  private readonly transport: MediaTransport

  constructor(
    readonly id: string,
    config: ListInput,
    private readonly deps: ExtraSourceDeps = {}
  ) {
    this.c = config
    this.paths = config.paths.slice()
    this.cursor = new PlaylistCursor(this.paths.length, { loop: config.loop, shuffle: config.shuffle, rng: deps.rng }, config.index)
    const v = this.video
    this.transport = new MediaTransport(v, { onStop: () => undefined, manageLoop: false })
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.onloadeddata = () => {
      this.status = 'ready'
      this.errorStreak = 0
    }
    v.onended = () => {
      if (this.c.autoAdvance) this.advance()
      else if (this.c.playing) {
        this.c = { ...this.c, playing: false }
        this.deps.patchInput?.(this.id, { playing: false })
      }
    }
    v.onerror = () => {
      this.errorStreak++
      if (this.paths.length > 0 && this.errorStreak < this.paths.length && this.c.autoAdvance) this.advance()
      else this.status = 'error'
    }
    this.syncLoopFlag()
    if (this.paths.length === 0) this.status = 'error'
    else this.show(this.cursor.current)
  }

  get audioSource(): HTMLMediaElement | null {
    return this.paths.length > 0 ? this.video : null
  }

  onAudioRouted(): void {
    this.video.muted = false
  }

  getTimeline(): TimelineInfo | null {
    return this.transport.info({ itemIndex: this.cursor.current, itemCount: this.paths.length })
  }

  seek(sec: number, opts?: { fast?: boolean }): void {
    this.transport.seek(sec, opts)
  }

  /** Số giây còn lại của mục hiện tại; null khi chưa biết thời lượng. */
  get remainingSec(): number | null {
    const v = this.video
    return Number.isFinite(v.duration) && v.duration > 0 ? Math.max(0, v.duration - v.currentTime) : null
  }

  /** Mục đang phát (chỉ số trong danh sách), -1 nếu rỗng. */
  get currentIndex(): number {
    return this.cursor.current
  }

  private syncLoopFlag(): void {
    // Chỉ một mục + lặp: để phần tử tự lặp cho mượt, không nạp lại.
    this.video.loop = this.c.loop && this.paths.length === 1
  }

  private show(i: number): void {
    if (i < 0 || i >= this.paths.length || this.disposed) return
    this.shown = i
    this.status = 'loading'
    const v = this.video
    v.src = toFileUrl(this.paths[i])
    if (this.c.playing) void v.play().catch(() => undefined)
  }

  private move(i: number | null): void {
    if (i === null) return
    this.show(i)
    this.deps.patchInput?.(this.id, { index: i })
  }

  private advance(): void {
    const n = this.cursor.next()
    if (n === null) {
      // Hết danh sách, không lặp: dừng ở mục cuối.
      this.c = { ...this.c, playing: false }
      this.deps.patchInput?.(this.id, { playing: false })
      return
    }
    this.move(n)
  }

  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void {
    const v = this.video
    if (this.paths.length === 0) {
      drawMessage(ctx, rect, 'Danh sách trống', alpha, 'error')
      return
    }
    if (this.status === 'error') {
      drawMessage(ctx, rect, 'Không mở được tệp', alpha, 'error')
      return
    }
    if (this.status !== 'ready') {
      drawMessage(ctx, rect, 'Đang tải…', alpha, 'info')
      return
    }
    if (v.videoWidth === 0) {
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0
      drawAudioCard(ctx, rect, alpha, {
        title: baseName(this.paths[this.shown] ?? ''),
        subtitle: `Mục ${this.cursor.current + 1}/${this.paths.length}`,
        level: 0,
        progress: dur ? v.currentTime / dur : 0
      })
      return
    }
    const r = fitContain(v.videoWidth, v.videoHeight, rect)
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.drawImage(v, r.x, r.y, r.w, r.h)
    ctx.restore()
  }

  update(config: InputConfig | ExtraInputConfig): boolean {
    if (config.kind !== 'list') return false
    if (config.paths.length !== this.paths.length || config.paths.some((p, i) => p !== this.paths[i])) return false
    const prev = this.c
    this.c = config
    const v = this.video
    this.cursor.setOptions({ loop: config.loop, shuffle: config.shuffle })
    this.syncLoopFlag()

    if (config.cmdToken !== prev.cmdToken) {
      if (config.cmd === 'next') this.move(this.cursor.next() ?? (this.cursor.length > 0 ? this.cursor.current : null))
      else if (config.cmd === 'prev') this.move(this.cursor.prev() ?? (this.cursor.length > 0 ? this.cursor.current : null))
      else if (this.cursor.jump(config.cmdIndex)) this.move(config.cmdIndex)
    }
    if (config.restartToken !== prev.restartToken) {
      this.transport.restart()
      void v.play().catch(() => undefined)
    } else if (config.playing !== prev.playing) {
      if (config.playing) void v.play().catch(() => undefined)
      else v.pause()
    }
    return true
  }

  dispose(): void {
    this.disposed = true
    const v = this.video
    v.onloadeddata = null
    v.onended = null
    v.onerror = null
    this.transport.dispose()
    v.pause()
    v.removeAttribute('src')
    v.load()
  }
}
