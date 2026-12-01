import { BrowserWindow, MessageChannelMain, sharedTexture, type MessagePortMain, type NativeImage, type OffscreenSharedTexture, type Session, type WebContents } from 'electron'
import { statSync, watch, type FSWatcher } from 'node:fs'
import { win32 } from 'node:path'
import { paintFpsFor, type PaintLevel } from '../../shared/paintRate'
import {
  browserAutoReload,
  REMOTE_IPC,
  type BrowserAckMsg,
  type BrowserFrameMsg,
  type BrowserRateMsg,
  type BrowserTextureMeta,
  type BrowserInput,
  type BrowserStatusMsg,
  type StartResult
} from '../../shared/remoteInputs'
import { buildInjectedCss, isNavigationAllowed, normalizeBrowserInput, validateBrowserUrl } from './browserConfig'
import { BROWSER_WATCH_DEBOUNCE_MS, createDebouncer, shouldIgnoreChange } from './browserWatch'
import { PendingCapture } from './browserAudio'
import { decideFrame, FrameMailbox, type FramePolicyState, type Rect } from './frameDrop'

const MAX_IN_FLIGHT = 2
/** Số lần gửi texture lỗi liên tiếp thì bỏ đường GPU, chuyển sang BGRA qua MessagePort. */
const MAX_TEXTURE_ERRORS = 5
/** Số paint liên tiếp không kèm texture thì coi là GPU/driver không cấp shared texture (paint đầu tiên có thể rỗng). */
const MAX_TEXTURE_MISSING = 4

interface TextureItem {
  tex: OffscreenSharedTexture
  seq: number
}

/** Đường GPU hỏng (không có texture / gửi lỗi) ở lần chạy này: các input sau dùng thẳng đường BGRA. */
let textureBroken = false
const textureApiPresent = (): boolean => typeof sharedTexture?.importSharedTexture === 'function'

interface Entry {
  config: BrowserInput
  win: BrowserWindow
  port: MessagePortMain
  cssKey: string | null
  policy: FramePolicyState
  seq: number
  lastImage: NativeImage | null
  frameW: number
  frameH: number
  closed: boolean
  /** 'texture': khung GPU (shared texture, không sao chép); 'bitmap': BGRA qua MessagePort (dự phòng). */
  mode: 'texture' | 'bitmap'
  mailbox: FrameMailbox<TextureItem> | null
  textureErrors: number
  /** Số paint liên tiếp không kèm texture dù đang ở chế độ GPU. */
  textureMissing: number
  /** Mức vẽ do renderer yêu cầu theo nơi source được nhìn thấy (paintRate.ts). */
  level: PaintLevel
  renderer: WebContents
  /** Thư mục của tệp HTML cục bộ (gốc khoá điều hướng file:); null với trang http(s). */
  rootDir: string | null
  stopWatch: (() => void) | null
}

const partitionOf = (id: string): string => `persist:mtmix-browser-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`

/** Khoá quyền + tải xuống + điều hướng ngoài http(s) cho một session trang web. */
function lockDown(ses: Session): void {
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
}

/** Khoá điều hướng: http(s) + (với input tệp cục bộ) file: trong cây thư mục của tệp đã chọn. Mở cửa sổ mới luôn bị chặn. */
function lockDownContents(wc: WebContents, getRoot: () => string | null): void {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (e: { preventDefault(): void }, url: string): void => {
    if (!isNavigationAllowed(url, getRoot())) e.preventDefault()
  }
  wc.on('will-navigate', guard)
  wc.on('will-redirect', guard)
  wc.on('will-frame-navigate', (e) => guard(e, e.url)) // cả khung con (iframe)
}

/** Kiểm tra tệp cục bộ tồn tại và là tệp thường; trả thông báo lỗi tiếng Việt nếu không. */
function checkLocalFile(path: string): string | null {
  try {
    return statSync(path).isFile() ? null : 'Đường dẫn là thư mục, không phải tệp .html.'
  } catch {
    return `Không tìm thấy tệp HTML: ${path}`
  }
}

const SANDBOX_PREFS = {
  nodeIntegration: false,
  contextIsolation: true,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  nodeIntegrationInSubFrames: false,
  spellcheck: false,
  backgroundThrottling: false
} as const

/**
 * Input "Trình duyệt web": BrowserWindow offscreen, mỗi `paint` → (chỉ vùng thay đổi) BGRA → MessagePort → renderer.
 * Renderer ack từng khung; main bỏ khung khi renderer chưa theo kịp (xem frameDrop.ts).
 * Âm thanh: trang luôn bị tắt tiếng cục bộ (setAudioMuted) để không phát ra loa; renderer lấy âm thanh qua
 * getDisplayMedia (handler trả frame chính của trang, xem armAudio) rồi đưa vào mixer. Capture vẫn nhận tiếng khi đã mute.
 */
export class BrowserHost {
  private readonly entries = new Map<string, Entry>()
  private readonly interactWindows = new Map<string, BrowserWindow>()
  private readonly pending = new PendingCapture()
  private readonly handledSessions = new WeakSet<Session>()

  async start(config: BrowserInput, renderer: WebContents, forceBitmap = false): Promise<StartResult> {
    const url = validateBrowserUrl(config.url)
    if (!url.ok) return { ok: false, error: url.error }
    if (url.local) {
      const err = checkLocalFile(url.local.path)
      if (err) return { ok: false, error: err }
    }
    this.stop(config.id)
    const cfg = normalizeBrowserInput(config)

    const partition = partitionOf(cfg.id)
    const mode: Entry['mode'] = textureBroken || forceBitmap || !textureApiPresent() ? 'bitmap' : 'texture'
    const win = new BrowserWindow({
      show: false,
      width: cfg.width,
      height: cfg.height,
      useContentSize: true,
      // Windows tự thu cửa sổ về vừa màn hình (VD 1440×912 ở màn 2880×1920 @200%) → trang bị hẹp, có viền đen.
      enableLargerThanScreen: true,
      frame: false,
      transparent: cfg.transparent,
      backgroundColor: cfg.transparent ? '#00000000' : '#ffffffff',
      webPreferences: { ...SANDBOX_PREFS, offscreen: mode === 'texture' ? { useSharedTexture: true } : true, partition }
    })
    // Ép lại kích thước sau khi tạo (Windows đã kẹp lúc tạo cửa sổ).
    win.setContentSize(cfg.width, cfg.height)
    const wc = win.webContents
    lockDown(wc.session)
    lockDownContents(wc, () => entry.rootDir)
    wc.setAudioMuted(true)
    wc.setFrameRate(cfg.fps)

    const { port1, port2 } = new MessageChannelMain()
    const entry: Entry = {
      config: cfg,
      win,
      port: port1,
      cssKey: null,
      policy: { inFlight: 0, maxInFlight: MAX_IN_FLIGHT, lastSentAt: 0, minIntervalMs: this.interval(cfg.fps), pending: null },
      seq: 0,
      lastImage: null,
      frameW: 0,
      frameH: 0,
      closed: false,
      mode,
      mailbox: null,
      textureErrors: 0,
      textureMissing: 0,
      level: 'full',
      renderer,
      rootDir: url.local?.dir ?? null,
      stopWatch: null
    }
    this.entries.set(cfg.id, entry)

    if (mode === 'texture') entry.mailbox = this.createMailbox(entry)

    port1.on('message', (e) => {
      const m = e.data as BrowserAckMsg | BrowserRateMsg
      if (m?.type === 'rate') {
        this.setLevel(entry, m.level)
        return
      }
      if (m?.type !== 'ack') return
      entry.policy.inFlight = Math.max(0, entry.policy.inFlight - 1)
      this.flushPending(entry) // khung bị bỏ trong lúc chờ phải được bù ngay khi renderer rảnh
    })
    port1.start()
    renderer.postMessage(REMOTE_IPC.browserPort, { id: cfg.id }, [port2])
    renderer.once('destroyed', () => this.stop(cfg.id))

    const status = (s: BrowserStatusMsg): void => {
      if (!entry.closed) port1.postMessage(s)
    }
    status({ type: 'status', status: 'loading' })

    wc.on('paint', (ev, dirty, image) => {
      const tex = ev.texture
      if (tex) {
        entry.textureMissing = 0
        if (entry.mailbox && !entry.closed) entry.mailbox.push({ tex, seq: ++entry.seq })
        else tex.release()
      } else if (entry.mode === 'texture') {
        if (++entry.textureMissing >= MAX_TEXTURE_MISSING) this.fallbackToBitmap(entry, `paint không kèm texture (dirty ${JSON.stringify(dirty)}, ảnh ${JSON.stringify(image.getSize())}, seq ${entry.seq})`) // GPU/driver không cấp shared texture
      } else {
        this.onPaint(entry, dirty, image)
      }
    })
    wc.on('did-start-loading', () => {
      entry.cssKey = null // điều hướng/tải lại xoá CSS đã chèn: khoá cũ không còn hiệu lực
      status({ type: 'status', status: 'loading' })
    })
    wc.on('did-finish-load', () => {
      void this.applyCss(entry)
      status({ type: 'status', status: 'ready' })
    })
    wc.on('dom-ready', () => void this.applyCss(entry))
    wc.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      const message = entry.rootDir && code === -6 ? 'Không tìm thấy tệp HTML (có thể đã bị xoá hoặc đổi tên).' : `Không tải được trang (${desc || code}).`
      status({ type: 'status', status: 'error', message })
    })
    wc.on('render-process-gone', () => status({ type: 'status', status: 'error', message: 'Tiến trình trang web đã dừng bất ngờ.' }))
    win.on('closed', () => {
      entry.closed = true
    })

    if (entry.rootDir && browserAutoReload(cfg)) this.startWatch(entry)

    try {
      await wc.loadURL(url.url)
    } catch {
      /* did-fail-load đã báo lỗi tới renderer */
    }
    wc.invalidate()
    return { ok: true }
  }

  /** Áp thay đổi không cần tạo lại cửa sổ: fps, CSS và tự tải lại khi tệp đổi. */
  async update(config: BrowserInput): Promise<void> {
    const e = this.entries.get(config.id)
    if (!e || e.closed) return
    const cfg = normalizeBrowserInput(config)
    e.config = { ...e.config, fps: cfg.fps, css: cfg.css, autoReload: cfg.autoReload }
    const wantWatch = !!e.rootDir && browserAutoReload(e.config)
    if (wantWatch && !e.stopWatch) this.startWatch(e)
    else if (!wantWatch) this.stopWatch(e)
    e.policy.minIntervalMs = this.interval(cfg.fps)
    e.win.webContents.setFrameRate(paintFpsFor(e.level, cfg.fps))
    await this.applyCss(e)
  }

  reload(id: string): void {
    const e = this.entries.get(id)
    if (e && !e.closed) e.win.webContents.reloadIgnoringCache()
  }

  /** Mở cùng trang trong cửa sổ thường (cùng session: đăng nhập ở đây sẽ áp dụng cho nguồn offscreen sau khi tải lại). */
  interact(id: string): void {
    const e = this.entries.get(id)
    if (!e || e.closed) return
    const existing = this.interactWindows.get(id)
    if (existing && !existing.isDestroyed()) {
      existing.focus()
      return
    }
    const w = new BrowserWindow({
      width: Math.min(1280, e.config.width),
      height: Math.min(800, e.config.height),
      title: `Tương tác – ${e.config.name}`,
      autoHideMenuBar: true,
      webPreferences: { ...SANDBOX_PREFS, partition: partitionOf(id) }
    })
    lockDown(w.webContents.session)
    lockDownContents(w.webContents, () => e.rootDir)
    w.webContents.setAudioMuted(true)
    this.interactWindows.set(id, w)
    w.on('closed', () => {
      this.interactWindows.delete(id)
      this.reload(id) // áp dụng thay đổi (đăng nhập, cookie) lên nguồn offscreen
    })
    void w.loadURL(e.win.webContents.getURL() || e.config.url)
  }

  /**
   * Renderer sắp gọi getDisplayMedia({audio, video}) để lấy âm thanh của trang `id`. Handler của session cửa sổ chính
   * (cài một lần) chỉ trả frame của trang đã arm; mọi yêu cầu khác bị từ chối.
   */
  armAudio(id: string, renderer: WebContents): StartResult {
    const e = this.entries.get(id)
    if (!e || e.closed || e.win.isDestroyed()) return { ok: false, error: 'Trang web chưa sẵn sàng để lấy âm thanh.' }
    const ses = renderer.session
    if (!this.handledSessions.has(ses)) {
      this.handledSessions.add(ses)
      ses.setDisplayMediaRequestHandler(
        (_req, callback) => {
          const target = this.pending.take()
          const t = target ? this.entries.get(target) : undefined
          if (!t || t.closed || t.win.isDestroyed()) {
            callback({}) // không có yêu cầu nào đang chờ: từ chối
            return
          }
          const frame = t.win.webContents.mainFrame
          callback({ video: frame, audio: frame })
        },
        { useSystemPicker: false }
      )
    }
    this.pending.arm(id)
    return { ok: true }
  }

  stop(id: string): void {
    this.pending.cancel(id)
    const e = this.entries.get(id)
    const iw = this.interactWindows.get(id)
    if (iw && !iw.isDestroyed()) iw.close()
    if (!e) return
    this.entries.delete(id)
    e.closed = true
    this.stopWatch(e)
    e.mailbox?.close()
    e.lastImage = null
    try {
      e.port.close()
    } catch {
      /* đã đóng */
    }
    if (!e.win.isDestroyed()) e.win.destroy()
  }

  stopAll(): void {
    for (const id of [...this.entries.keys()]) this.stop(id)
  }

  // ------------------------------------------------------------------ nội bộ
  private interval(fps: number): number {
    return Math.max(1, Math.floor(1000 / fps) - 3) // dư địa cho jitter của paint
  }

  /**
   * Theo dõi thư mục của tệp HTML (đệ quy: css/, img/…) và tải lại trang sau 300 ms yên lặng.
   * Ổ đĩa gốc (C:\) chỉ theo dõi một cấp để khỏi quét cả ổ.
   */
  private startWatch(e: Entry): void {
    this.stopWatch(e)
    const dir = e.rootDir
    if (!dir) return
    const debounced = createDebouncer(() => {
      if (!e.closed && !e.win.isDestroyed()) e.win.webContents.reloadIgnoringCache()
    }, BROWSER_WATCH_DEBOUNCE_MS)
    let w: FSWatcher
    try {
      const isRoot = win32.parse(dir).root.toLowerCase() === dir.toLowerCase()
      w = watch(dir, { recursive: !isRoot, persistent: false }, (_type, name) => {
        if (!shouldIgnoreChange(name?.toString())) debounced.trigger()
      })
    } catch {
      return // thư mục không theo dõi được (quyền, ổ mạng): vẫn có nút "Tải lại trang"
    }
    const close = (): void => {
      debounced.cancel()
      w.close()
      if (e.stopWatch === close) e.stopWatch = null
    }
    w.on('error', close)
    e.stopWatch = close
  }

  private stopWatch(e: Entry): void {
    e.stopWatch?.()
    e.stopWatch = null
  }

  private async applyCss(e: Entry): Promise<void> {
    if (e.closed || e.win.isDestroyed()) return
    const wc = e.win.webContents
    try {
      if (e.cssKey) await wc.removeInsertedCSS(e.cssKey)
      e.cssKey = null
      const css = buildInjectedCss(e.config)
      if (css) e.cssKey = await wc.insertCSS(css)
    } catch {
      /* trang đang điều hướng */
    }
  }

  private createMailbox(e: Entry): FrameMailbox<TextureItem> {
    return new FrameMailbox<TextureItem>(
      {
        send: async (item) => {
          let imported: Electron.SharedTextureImported
          try {
            imported = sharedTexture.importSharedTexture({ textureInfo: item.tex.textureInfo, allReferencesReleased: () => item.tex.release() })
          } catch (err) {
            item.tex.release()
            throw err
          }
          try {
            const meta: BrowserTextureMeta = { id: e.config.id, seq: item.seq }
            await sharedTexture.sendSharedTexture({ frame: e.renderer.mainFrame, importedSharedTexture: imported }, meta)
            e.textureErrors = 0
          } finally {
            imported.release()
          }
        },
        discard: (item) => item.tex.release(),
        onError: (err) => {
          if (e.closed || e.mode !== 'texture') return
          if (++e.textureErrors >= MAX_TEXTURE_ERRORS) this.fallbackToBitmap(e, `gửi texture lỗi: ${(err as Error)?.message ?? err}`)
        }
      },
      MAX_IN_FLIGHT
    )
  }

  /** Bỏ đường GPU: dựng lại cửa sổ ở chế độ BGRA (cùng id, cùng cổng nhận mới). */
  private fallbackToBitmap(e: Entry, why: string): void {
    if (e.closed || e.mode !== 'texture') return
    console.warn(`[MTMix] ${e.config.id}: tắt đường shared texture (${why}); dùng BGRA.`)
    textureBroken = true
    e.mode = 'bitmap' // chặn gọi lại trong lúc dựng lại
    const { config, renderer } = e
    if (renderer.isDestroyed()) return
    void this.start(config, renderer, true)
  }

  /** Renderer báo mức nhìn thấy mới: đổi tốc độ vẽ offscreen; lên 'full' thì vẽ lại ngay để khỏi hiện khung cũ. */
  private setLevel(e: Entry, level: PaintLevel): void {
    if (e.closed || e.win.isDestroyed() || level === e.level) return
    e.level = level
    const wc = e.win.webContents
    wc.setFrameRate(paintFpsFor(level, e.config.fps))
    if (level === 'full') wc.invalidate()
  }

  private onPaint(e: Entry, dirty: Electron.Rectangle, image: NativeImage): void {
    if (e.closed) return
    const { width: fw, height: fh } = image.getSize()
    if (fw === 0 || fh === 0) return
    e.lastImage = image
    // dirty tính theo DIP; ảnh có thể lớn hơn nếu màn hình có hệ số tỉ lệ ≠ 1.
    const sx = fw / e.config.width
    const sy = fh / e.config.height
    let d: Rect = { x: dirty.x * sx, y: dirty.y * sy, w: dirty.width * sx, h: dirty.height * sy }
    if (fw !== e.frameW || fh !== e.frameH) {
      e.frameW = fw // đổi cỡ khung: renderer dựng lại canvas nên phải nhận toàn khung
      e.frameH = fh
      d = { x: 0, y: 0, w: fw, h: fh }
    }
    this.send(e, d, image, fw, fh)
  }

  private flushPending(e: Entry): void {
    if (e.closed || !e.lastImage || !e.policy.pending) return
    const { width, height } = e.lastImage.getSize()
    this.send(e, { x: 0, y: 0, w: 0, h: 0 }, e.lastImage, width, height)
  }

  private send(e: Entry, dirty: Rect, image: NativeImage, fw: number, fh: number): void {
    const now = Date.now()
    const d = decideFrame(e.policy, dirty, { w: fw, h: fh }, now)
    e.policy.pending = d.pending
    if (d.action === 'drop') return
    const r = d.rect
    const full = r.x === 0 && r.y === 0 && r.w === fw && r.h === fh
    const bitmap = (full ? image : image.crop({ x: r.x, y: r.y, width: r.w, height: r.h })).toBitmap()
    const msg: BrowserFrameMsg = { type: 'frame', seq: ++e.seq, frameW: fw, frameH: fh, x: r.x, y: r.y, w: r.w, h: r.h, bitmap }
    e.policy.inFlight += 1
    e.policy.lastSentAt = now
    try {
      e.port.postMessage(msg)
    } catch {
      e.policy.inFlight = Math.max(0, e.policy.inFlight - 1)
    }
  }
}
