// Compositor: vòng render Canvas 2D (1920×1080 @30fps) cho Program (+transition đang chạy),
// overlay 1–4 và Preview; vẽ thumbnail cho các ô input ở tần số thấp.

import { OVERLAY_COUNT, type InputConfig } from '@shared/types'
import type { ProductionAction, ProductionState } from '../store/production'
import { FrameListeners } from './frameListeners'
import { FramePacer } from './output/pacer'
import { createSource, type ExtraSourceDeps, type InputSource } from './sources'
import { STILL_REFRESH_MS, StillDetector } from './stillness'
import {
  computeTransitionFrame,
  progressFromTime,
  stepOverlayAlpha,
  type DrawParams
} from './transitions'

export const PROGRAM_SIZE = { w: 1920, h: 1080 } as const
export const PREVIEW_SIZE = { w: 1280, h: 720 } as const
export const THUMB_SIZE = { w: 192, h: 108 } as const
export const TARGET_FPS = 30
/**
 * Program được vẽ theo nhịp màn hình (tối đa 60 Hz) chứ không khoá 30: nếu khoá 30 trên màn 60 Hz,
 * nhịp vẽ "lệch pha" với video 30 fps nên có lúc lấy trùng một khung rồi bỏ khung kế tiếp (giật).
 * Ghi/stream/output vẫn lấy mẫu 30 fps qua captureStream(30).
 */
export const RENDER_FPS_CAP = 60
/** rAF im lâu hơn mức này (cửa sổ thu nhỏ / bị che) thì nhịp Worker vẽ thay. */
const RAF_STALL_MS = 50
const TICKER_MS = 10
export const OVERLAY_FADE_MS = 300
const THUMB_INTERVAL_MS = 200
const FPS_REPORT_MS = 500

export interface CompositorDeps {
  getState: () => ProductionState
  dispatch: (a: ProductionAction) => void
  onFps?: (fps: number) => void
  /** Đang ghi / stream: Program phải được vẽ đủ nhịp kể cả khi hình đứng yên. */
  isCapturing?: () => boolean
}

export class Compositor {
  private sources = new Map<string, { config: InputConfig; source: InputSource; serial: number }>()
  private nextSerial = 1
  private readonly programStillness = new StillDetector()
  private readonly previewStillness = new StillDetector()
  private readonly previewPacer = new FramePacer(TARGET_FPS)
  /** Hình Program không đổi từ một lúc: cửa sổ Output khỏi chép lại. */
  programStill = false
  private thumbs = new Map<string, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>()
  private overlayAlpha: number[] = Array.from({ length: OVERLAY_COUNT }, () => 0)
  private programCtx: CanvasRenderingContext2D
  private previewCtx: CanvasRenderingContext2D
  private raf = 0
  private running = false
  private lastFrame = 0
  private lastTick = 0
  private lastThumbs = 0
  private lastPreview = 0
  private lastProgram = 0
  private lastRafAt = 0
  private uiVisible = true
  private ticker: Worker | null = null
  private programFrameListeners = new FrameListeners()
  private fpsFrames = 0
  private fpsSince = 0

  constructor(
    readonly programCanvas: HTMLCanvasElement,
    readonly previewCanvas: HTMLCanvasElement,
    private deps: CompositorDeps
  ) {
    programCanvas.width = PROGRAM_SIZE.w
    programCanvas.height = PROGRAM_SIZE.h
    previewCanvas.width = PREVIEW_SIZE.w
    previewCanvas.height = PREVIEW_SIZE.h
    const p = programCanvas.getContext('2d', { alpha: false })
    const v = previewCanvas.getContext('2d', { alpha: false })
    if (!p || !v) throw new Error('Canvas 2D không khả dụng')
    this.programCtx = p
    this.previewCtx = v
    this.syncInputs(deps.getState().inputs)
  }

  /** Đồng bộ registry source với danh sách input trong store. */
  syncInputs(inputs: InputConfig[]): void {
    const live = new Set(inputs.map((i) => i.id))
    for (const [id, entry] of this.sources) {
      if (!live.has(id)) {
        entry.source.dispose()
        this.sources.delete(id)
      }
    }
    for (const config of inputs) {
      const entry = this.sources.get(config.id)
      if (!entry) {
        this.sources.set(config.id, { config, source: createSource(config, this.sourceDeps), serial: this.nextSerial++ })
      } else if (entry.config !== config) {
        if (entry.source.update(config)) {
          entry.config = config
        } else {
          entry.source.dispose()
          this.sources.set(config.id, { config, source: createSource(config, this.sourceDeps), serial: this.nextSerial++ })
        }
      }
    }
  }

  /** Phụ thuộc cho source bổ sung: ghi ngược cấu hình và tra source khác (lazy, luôn lấy source hiện tại). */
  private readonly sourceDeps: ExtraSourceDeps = {
    patchInput: (id, patch) => this.deps.dispatch({ type: 'updateInput', id, patch: patch as Partial<InputConfig> }),
    resolveSource: (id) => this.sources.get(id)?.source ?? null
  }

  getSource(id: string): InputSource | undefined {
    return this.sources.get(id)?.source
  }

  /** Đăng ký canvas thumbnail cho một ô input; trả về hàm huỷ đăng ký. */
  registerThumb(id: string, canvas: HTMLCanvasElement): () => void {
    canvas.width = THUMB_SIZE.w
    canvas.height = THUMB_SIZE.h
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return () => undefined
    const entry = { canvas, ctx }
    this.thumbs.set(id, entry)
    this.drawThumb(id, entry)
    return () => {
      if (this.thumbs.get(id) === entry) this.thumbs.delete(id)
    }
  }

  /** Cửa sổ thu nhỏ / ẩn thì ngừng vẽ Preview và thumbnail (không ai nhìn); Program vẫn chạy cho ghi / stream. */
  setUiVisible(visible: boolean): void {
    if (visible && !this.uiVisible) {
      this.lastPreview = 0
      this.previewPacer.reset()
      this.lastThumbs = 0
    }
    this.uiVisible = visible
  }

  /** Goi ngay sau khi Program ve xong moi frame (ke ca khi nhip Worker thay rAF luc cua so thu nho). */
  onProgramFrame(cb: () => void): () => void {
    return this.programFrameListeners.add(cb)
  }

  start(): void {
    if (this.running) return
    this.running = true
    const t = performance.now()
    this.lastFrame = t
    this.lastTick = t
    this.fpsSince = t
    this.fpsFrames = 0
    this.raf = requestAnimationFrame(this.loop)
    this.startTicker()
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.stopTicker()
  }

  dispose(): void {
    this.stop()
    for (const { source } of this.sources.values()) source.dispose()
    this.sources.clear()
    this.thumbs.clear()
  }

  private loop = (now: number): void => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    this.lastRafAt = performance.now()
    this.frame(now)
  }

  /**
   * Nhịp dự phòng chạy trong Web Worker (không bị Chromium dừng): khi cửa sổ bị thu nhỏ, rAF ngừng hẳn
   * nên Program đứng hình và bản ghi / stream nhận 0 khung/giây. Worker gõ nhịp đều; chỉ vẽ khi rAF đã im > 50 ms.
   */
  private startTicker(): void {
    if (this.ticker) return
    try {
      const src = 'let h=0;onmessage=(e)=>{clearInterval(h);if(e.data>0)h=setInterval(()=>postMessage(0),e.data)}'
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
      this.ticker = new Worker(url)
      URL.revokeObjectURL(url)
      this.ticker.onmessage = () => {
        if (!this.running) return
        const now = performance.now()
        if (now - this.lastRafAt > RAF_STALL_MS) this.frame(now)
      }
      // Gõ dày (10 ms) vì bộ hẹn giờ Windows ~15,6 ms làm nhịp 33 ms lệch còn ~25 fps; frame() tự giới hạn tần số vẽ.
      this.ticker.postMessage(TICKER_MS)
    } catch {
      this.ticker = null // môi trường không có Worker (test): chỉ dùng rAF
    }
  }

  private stopTicker(): void {
    this.ticker?.terminate()
    this.ticker = null
  }

  private frame(now: number): void {
    const interval = 1000 / RENDER_FPS_CAP
    const elapsed = now - this.lastFrame
    if (elapsed < interval - 1.5) return
    this.lastFrame = now - (elapsed % interval)
    this.renderFrame(now)
  }

  private renderFrame(now: number): void {
    // Transition tự động tiến theo thời gian thực, không theo số frame.
    const t0 = this.deps.getState().transition
    if (t0 && t0.mode === 'auto') {
      this.deps.dispatch({ type: 'transitionTick', progress: progressFromTime(t0.startedAt, now, t0.durationMs) })
    }
    const state = this.deps.getState()

    const dt = now - this.lastTick
    this.lastTick = now
    for (let c = 0; c < OVERLAY_COUNT; c++) {
      this.overlayAlpha[c] = stepOverlayAlpha(this.overlayAlpha[c], state.overlays[c].on ? 1 : 0, dt, OVERLAY_FADE_MS)
    }

    // Hình đứng yên thì khỏi vẽ lại (chỉ làm tươi mỗi giây). Đang ghi / stream vẫn vẽ đủ: captureStream chỉ ra khung khi canvas được vẽ.
    this.programStill = this.programStillness.update(this.programKey(state), now)
    if (!this.programStill || this.deps.isCapturing?.() || now - this.lastProgram >= STILL_REFRESH_MS) {
      this.lastProgram = now
      this.renderProgram(state)
    }
    this.programFrameListeners.emit()
    // Preview và thumbnail chỉ phục vụ giao diện: cửa sổ thu nhỏ / bị che thì bỏ qua (Program vẫn chạy cho ghi / stream).
    const uiVisible = this.uiVisible
    if (uiVisible && this.previewPacer.due(now)) {
      const still = this.previewStillness.update(this.layerKey(state.previewId), now)
      if (!still || now - this.lastPreview >= STILL_REFRESH_MS) {
        this.lastPreview = now
        this.renderPreview(state)
      }
    }

    if (uiVisible && now - this.lastThumbs >= THUMB_INTERVAL_MS) {
      this.lastThumbs = now
      this.drawThumbs()
    }

    this.fpsFrames++
    const span = now - this.fpsSince
    if (span >= FPS_REPORT_MS) {
      this.deps.onFps?.((this.fpsFrames * 1000) / span)
      this.fpsFrames = 0
      this.fpsSince = now
    }
  }

  /** Chữ ký nội dung một input; null = luôn chuyển động / không biết. */
  private layerKey(id: string | null): string | null {
    const e = id ? this.sources.get(id) : undefined
    if (!e) return '-'
    const rev = e.source.revision?.() ?? null
    return rev === null ? null : `${e.serial}:${e.source.status}:${rev}`
  }

  private programKey(state: ProductionState): string | null {
    if (state.transition) return null
    let key = this.layerKey(state.programId)
    for (let c = 0; c < OVERLAY_COUNT && key !== null; c++) {
      const alpha = this.overlayAlpha[c]
      if (alpha <= 0) continue
      const k = this.layerKey(state.overlays[c].inputId)
      key = k === null ? null : `${key}|${c}:${alpha}:${k}`
    }
    return key
  }

  private renderProgram(state: ProductionState): void {
    const ctx = this.programCtx
    const { w, h } = PROGRAM_SIZE
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)

    const t = state.transition
    if (t) {
      const frame = computeTransitionFrame(t.kind, t.progress)
      const out = t.fromId ? this.getSource(t.fromId) : undefined
      const inc = this.getSource(t.toId)
      const drawOut = (): void => this.drawLayer(ctx, out, frame.outgoing, w, h, true)
      const drawIn = (): void => this.drawLayer(ctx, inc, frame.incoming, w, h, true)
      if (frame.incomingBelow) {
        drawIn()
        drawOut()
      } else {
        drawOut()
        drawIn()
      }
    } else if (state.programId) {
      this.drawLayer(ctx, this.getSource(state.programId), IDENTITY, w, h, false) // nền đã đổ đen ở trên
    }

    // Overlay 1..4 vẽ đè theo thứ tự.
    for (let c = 0; c < OVERLAY_COUNT; c++) {
      const alpha = this.overlayAlpha[c]
      const id = state.overlays[c].inputId
      if (alpha <= 0 || !id) continue
      this.drawLayer(ctx, this.getSource(id), { ...IDENTITY, alpha }, w, h, false)
    }
  }

  private renderPreview(state: ProductionState): void {
    const ctx = this.previewCtx
    const { w, h } = PREVIEW_SIZE
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    if (state.previewId) this.drawLayer(ctx, this.getSource(state.previewId), IDENTITY, w, h, false)
  }

  private drawLayer(
    ctx: CanvasRenderingContext2D,
    source: InputSource | undefined,
    p: DrawParams,
    w: number,
    h: number,
    plate: boolean
  ): void {
    if (p.alpha <= 0) return
    ctx.save()
    if (p.clip) {
      ctx.beginPath()
      ctx.rect(p.clip.x * w, p.clip.y * h, p.clip.w * w, p.clip.h * h)
      ctx.clip()
    }
    ctx.translate(w / 2 + p.offsetX * w, h / 2 + p.offsetY * h)
    ctx.scale(p.scale, p.scale)
    ctx.translate(-w / 2, -h / 2)
    ctx.globalAlpha = p.alpha
    if (plate) {
      // Nền đen dưới mỗi lớp để hai hình không "lọt" vào nhau khi trượt/zoom.
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, h)
    }
    source?.draw(ctx, { x: 0, y: 0, w, h }, 1)
    ctx.restore()
  }

  private drawThumbs(): void {
    for (const [id, entry] of this.thumbs) this.drawThumb(id, entry)
  }

  private drawThumb(id: string, { canvas, ctx }: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }): void {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    this.getSource(id)?.draw(ctx, { x: 0, y: 0, w: canvas.width, h: canvas.height }, 1)
  }
}

const IDENTITY: DrawParams = { alpha: 1, scale: 1, offsetX: 0, offsetY: 0 }
