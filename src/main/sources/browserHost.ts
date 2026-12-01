import { BrowserWindow, MessageChannelMain, type MessagePortMain, type NativeImage, type Session, type WebContents } from 'electron'
import { REMOTE_IPC, type BrowserAckMsg, type BrowserFrameMsg, type BrowserInput, type BrowserStatusMsg, type StartResult } from '../../shared/remoteInputs'
import { buildInjectedCss, normalizeBrowserInput, validateBrowserUrl } from './browserConfig'
import { PendingCapture } from './browserAudio'
import { decideFrame, type FramePolicyState, type Rect } from './frameDrop'

const MAX_IN_FLIGHT = 2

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
}

const partitionOf = (id: string): string => `persist:mtmix-browser-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`

/** Khoá quyền + tải xuống + điều hướng ngoài http(s) cho một session trang web. */
function lockDown(ses: Session): void {
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
}

function lockDownContents(wc: WebContents): void {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (e: { preventDefault(): void }, url: string): void => {
    if (!/^https?:/i.test(url)) e.preventDefault()
  }
  wc.on('will-navigate', guard)
  wc.on('will-redirect', guard)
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

  async start(config: BrowserInput, renderer: WebContents): Promise<StartResult> {
    const url = validateBrowserUrl(config.url)
    if (!url.ok) return { ok: false, error: url.error }
    this.stop(config.id)
    const cfg = normalizeBrowserInput(config)

    const partition = partitionOf(cfg.id)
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
      webPreferences: { ...SANDBOX_PREFS, offscreen: true, partition }
    })
    // Ép lại kích thước sau khi tạo (Windows đã kẹp lúc tạo cửa sổ).
    win.setContentSize(cfg.width, cfg.height)
    const wc = win.webContents
    lockDown(wc.session)
    lockDownContents(wc)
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
      closed: false
    }
    this.entries.set(cfg.id, entry)

    port1.on('message', (e) => {
      const m = e.data as BrowserAckMsg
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

    wc.on('paint', (_e, dirty, image) => this.onPaint(entry, dirty, image))
    wc.on('did-start-loading', () => status({ type: 'status', status: 'loading' }))
    wc.on('did-finish-load', () => {
      void this.applyCss(entry)
      status({ type: 'status', status: 'ready' })
    })
    wc.on('dom-ready', () => void this.applyCss(entry))
    wc.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
      if (isMainFrame && code !== -3) status({ type: 'status', status: 'error', message: `Không tải được trang (${desc || code}).` })
    })
    wc.on('render-process-gone', () => status({ type: 'status', status: 'error', message: 'Tiến trình trang web đã dừng bất ngờ.' }))
    win.on('closed', () => {
      entry.closed = true
    })

    try {
      await wc.loadURL(url.url)
    } catch {
      /* did-fail-load đã báo lỗi tới renderer */
    }
    wc.invalidate()
    return { ok: true }
  }

  /** Áp thay đổi không cần tạo lại cửa sổ: fps và CSS. */
  async update(config: BrowserInput): Promise<void> {
    const e = this.entries.get(config.id)
    if (!e || e.closed) return
    const cfg = normalizeBrowserInput(config)
    e.config = { ...e.config, fps: cfg.fps, css: cfg.css }
    e.policy.minIntervalMs = this.interval(cfg.fps)
    e.win.webContents.setFrameRate(cfg.fps)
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
    lockDownContents(w.webContents)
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
