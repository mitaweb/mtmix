// Kiểu dùng chung cho các input "từ xa": Luồng mạng, Trình duyệt web, PowerPoint.
// Chỉ chứa kiểu + hằng số (không import electron / DOM) để main, preload và renderer cùng dùng.

import type { PaintLevel } from './paintRate'
import type { PptLiveCommand, PptLiveState } from './pptLive'
import type { InputAudio } from './types'

export type RemoteInputKind = 'stream' | 'browser' | 'powerpoint'

interface RemoteInputBase {
  id: string
  name: string
  audio: InputAudio
}

// ---------------------------------------------------------------- Luồng mạng
export type StreamProtocol = 'rtmp' | 'srt' | 'rtsp' | 'hls' | 'udp' | 'http'
/** pull = mình kết nối tới nguồn (RTMP pull / SRT caller); listen = mở cổng chờ nguồn đẩy tới. */
export type StreamMode = 'pull' | 'listen'

export interface StreamInput extends RemoteInputBase {
  kind: 'stream'
  protocol: StreamProtocol
  /** URL nguồn (chế độ pull). Với listen thì bỏ qua và dùng listenPort/streamKey. */
  url: string
  /** RTMP và SRT hỗ trợ cả hai; các giao thức khác luôn là pull. */
  mode: StreamMode
  /** Cổng chờ (listen). RTMP mặc định 1935, SRT mặc định 9000. */
  listenPort: number
  /** RTMP listen: ứng dụng (mặc định "live") và khoá → rtmp://0.0.0.0:<port>/<app>/<key>. */
  listenApp: string
  streamKey: string
  /** Độ trễ SRT (ms). */
  latencyMs: number
  /** Mật khẩu SRT (để trống = không mã hoá). Lưu cục bộ, được che trong log. */
  passphrase: string
  /** RTSP: truyền tải TCP (ổn định) hay UDP. */
  rtspTcp: boolean
  /** Tự kết nối lại khi mất tín hiệu. */
  reconnect: boolean
}

export type StreamStatusKind = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error'

export interface StreamStatus {
  id: string
  status: StreamStatusKind
  /** Số lần đã thử kết nối lại (0 khi đang live). */
  attempt: number
  /** Thời gian chờ trước lần thử tiếp (ms) khi reconnecting. */
  retryInMs?: number
  error?: string
  /** 30 dòng log ffmpeg cuối, đã che khoá/mật khẩu. */
  logTail: string[]
  /** Tăng mỗi lần ffmpeg khởi động lại: renderer phải dựng lại MediaSource. */
  generation: number
}

export interface StreamChunkMsg {
  id: string
  generation: number
  /** Dữ liệu fragmented MP4. */
  data: Uint8Array
}

// ---------------------------------------------------------- Trình duyệt web
export interface BrowserInput extends RemoteInputBase {
  kind: 'browser'
  url: string
  width: number
  height: number
  fps: number
  transparent: boolean
  css: string
  /** Chỉ dùng khi `url` là tệp HTML cục bộ: tự tải lại khi tệp/tài nguyên cạnh nó thay đổi. Thiếu = bật. */
  autoReload?: boolean
}

/** `url` có phải tệp cục bộ (URL file:// hoặc đường dẫn Windows C:\… / \\máy\…) — chỉ để UI quyết định hiện tuỳ chọn; main mới là nơi kiểm tra thật. */
export const isLocalFileUrl = (url: string): boolean => /^\s*["']?(?:file:|[a-zA-Z]:[\\/]|\\\\)/i.test(url)
/** Tự tải lại khi tệp đổi: mặc định bật (với input tệp cục bộ). */
export const browserAutoReload = (c: Pick<BrowserInput, 'url' | 'autoReload'>): boolean => isLocalFileUrl(c.url) && c.autoReload !== false

/** Cổng khung hình: main gửi qua MessagePort, renderer trả ack. */
export interface BrowserFrameMsg {
  type: 'frame'
  seq: number
  /** Kích thước toàn khung (để renderer dựng lại canvas khi đổi cỡ). */
  frameW: number
  frameH: number
  /** Vùng chứa dữ liệu (toàn khung hoặc vùng thay đổi). */
  x: number
  y: number
  w: number
  h: number
  /** BGRA (thứ tự byte của Skia/Windows), w*h*4 byte. */
  bitmap: Uint8Array
}
export interface BrowserAckMsg {
  type: 'ack'
  seq: number
}
/** renderer -> main (qua cổng khung hình): mức vẽ mong muốn của trang, theo nơi source đang được nhìn thấy (xem paintRate.ts). */
export interface BrowserRateMsg {
  type: 'rate'
  level: PaintLevel
}
/** Khung GPU (shared texture): main gửi kèm siêu dữ liệu này; renderer lấy VideoFrame rồi vẽ vào canvas bề mặt. */
export interface BrowserTextureMeta {
  id: string
  seq: number
}
/** Phần của SharedTextureImported mà renderer dùng (shared không import electron). `getVideoFrame` trả VideoFrame. */
export interface BrowserTextureHandle {
  getVideoFrame(): unknown
  release(): void
}
export type BrowserTextureReceiver = (tex: BrowserTextureHandle, meta: BrowserTextureMeta) => Promise<void> | void
/** main -> renderer qua cùng cổng: trạng thái tải trang. */
export interface BrowserStatusMsg {
  type: 'status'
  status: 'loading' | 'ready' | 'error'
  message?: string
}
/** Tên thông điệp window.postMessage mà preload dùng để chuyển MessagePort sang renderer (main world). */
export const BROWSER_PORT_MESSAGE = 'mtmix-remote-browser-port'
export interface BrowserPortMsg {
  channel: typeof BROWSER_PORT_MESSAGE
  id: string
}

// ----------------------------------------------------------------- PowerPoint
/** live = trình chiếu PowerPoint thật (giữ hiệu ứng, chuyển cảnh, video); static = xuất ảnh PNG từng slide. */
export type PowerPointMode = 'live' | 'static'
/** Tệp cũ chưa có `mode` được coi là live. */
export const pptMode = (c: { mode?: PowerPointMode }): PowerPointMode => (c.mode === 'static' ? 'static' : 'live')

export interface PowerPointInput extends RemoteInputBase {
  kind: 'powerpoint'
  path: string
  mode?: PowerPointMode
  /** Chỉ số slide hiện tại (bắt đầu từ 0). Live: slide đang chiếu gần nhất (chỉ để nhớ, không tự chiếu khi mở dự án). */
  slide: number
  /** Thời gian crossfade khi đổi slide (ms). 0 = cắt thẳng. */
  fadeMs: number
}

export interface PptLiveFrame {
  id: string
  data: Uint8Array
}

export interface PptExportResult {
  ok: boolean
  /** Đường dẫn tuyệt đối từng slide PNG theo thứ tự. */
  slides: string[]
  error?: string
}

export type RemoteInputConfig = StreamInput | BrowserInput | PowerPointInput

export const REMOTE_KINDS: readonly RemoteInputKind[] = ['stream', 'browser', 'powerpoint']
export function isRemoteInputConfig(c: { kind: string }): c is RemoteInputConfig {
  return (REMOTE_KINDS as readonly string[]).includes(c.kind)
}

// ----------------------------------------------------------------------- IPC
export const REMOTE_IPC = {
  streamStart: 'remote:stream:start',
  streamStop: 'remote:stream:stop',
  streamData: 'remote:stream:data',
  streamStatus: 'remote:stream:status',
  browserStart: 'remote:browser:start',
  browserUpdate: 'remote:browser:update',
  browserStop: 'remote:browser:stop',
  browserReload: 'remote:browser:reload',
  browserInteract: 'remote:browser:interact',
  /** renderer -> main: hộp thoại chọn tệp .html/.htm, trả đường dẫn hoặc null. */
  browserPickHtml: 'remote:browser:pick-html',
  /** renderer -> main: báo input sắp gọi getDisplayMedia để lấy âm thanh trang (xem main/sources/browserAudio.ts). */
  browserAudioArm: 'remote:browser:audio-arm',
  /** main -> renderer: kèm MessagePort (e.ports[0]) để nhận khung hình. */
  browserPort: 'remote:browser:port',
  pptPick: 'remote:ppt:pick',
  pptExport: 'remote:ppt:export',
  pptLiveStart: 'remote:ppt:live:start',
  pptLiveCommand: 'remote:ppt:live:command',
  pptLiveStop: 'remote:ppt:live:stop',
  pptLiveFrame: 'remote:ppt:live:frame',
  pptLiveState: 'remote:ppt:live:state'
} as const

export interface StartResult {
  ok: boolean
  error?: string
}

/** Phần API gắn vào window.mtmix.remote (preload). */
export interface RemoteInputsApi {
  stream: {
    start(config: StreamInput): Promise<StartResult>
    stop(id: string): Promise<void>
    onData(cb: (msg: StreamChunkMsg) => void): () => void
    onStatus(cb: (status: StreamStatus) => void): () => void
  }
  browser: {
    start(config: BrowserInput): Promise<StartResult>
    update(config: BrowserInput): Promise<void>
    stop(id: string): Promise<void>
    reload(id: string): Promise<void>
    /** Mở cùng trang trong cửa sổ thường để thao tác (đăng nhập, bấm nút…). */
    interact(id: string): Promise<void>
    /** Hộp thoại chọn tệp HTML cục bộ (.html/.htm). null nếu huỷ. */
    pickHtml(): Promise<string | null>
    /** Cho phép đúng một lời gọi getDisplayMedia kế tiếp nhận âm thanh của trang này. */
    armAudio?(id: string): Promise<StartResult>
    /** Nhận khung GPU (shared texture) của mọi input Trình duyệt; một receiver duy nhất, phân phối theo meta.id. Thiếu = chỉ có đường BGRA. */
    setTextureReceiver?(cb: BrowserTextureReceiver): void
  }
  powerpoint: {
    pick(): Promise<string | null>
    export(path: string): Promise<PptExportResult>
    /** Trình chiếu PowerPoint thật (điều khiển PowerPoint qua COM, quay cửa sổ trình chiếu). */
    live: {
      start(id: string, path: string, slide?: number): Promise<StartResult>
      command(id: string, cmd: PptLiveCommand): Promise<void>
      stop(id: string): Promise<void>
      /** Khung hình (JPEG) của cửa sổ trình chiếu do main quay bằng ffmpeg gfxcapture. */
      onFrame(cb: (frame: PptLiveFrame) => void): () => void
      onState(cb: (state: PptLiveState) => void): () => void
    }
  }
}

export const DEFAULT_AUDIO: InputAudio = { gainDb: 0, muted: false, followVideo: false }

export function defaultStreamInput(id: string, name = 'Luồng mạng'): StreamInput {
  return {
    id,
    name,
    kind: 'stream',
    audio: { ...DEFAULT_AUDIO },
    protocol: 'rtmp',
    url: '',
    mode: 'listen',
    listenPort: 1935,
    listenApp: 'live',
    streamKey: 'mtmix',
    latencyMs: 120,
    passphrase: '',
    rtspTcp: true,
    reconnect: true
  }
}

export function defaultBrowserInput(id: string, name = 'Trình duyệt web'): BrowserInput {
  return {
    id,
    name,
    kind: 'browser',
    audio: { ...DEFAULT_AUDIO },
    url: 'https://example.com',
    width: 1920,
    height: 1080,
    fps: 30,
    transparent: false,
    css: '',
    autoReload: true
  }
}

export function defaultPowerPointInput(id: string, name = 'PowerPoint'): PowerPointInput {
  return { id, name, kind: 'powerpoint', audio: { gainDb: 0, muted: false, followVideo: false }, path: '', mode: 'live', slide: 0, fadeMs: 400 }
}

export function defaultRemoteInput(kind: RemoteInputKind, id: string): RemoteInputConfig {
  switch (kind) {
    case 'stream':
      return defaultStreamInput(id)
    case 'browser':
      return defaultBrowserInput(id)
    case 'powerpoint':
      return defaultPowerPointInput(id)
  }
}

// ------------------------------------------------------ Tiện ích URL dùng chung (main + editor)
export const STREAM_SCHEMES: Record<StreamProtocol, string[]> = {
  rtmp: ['rtmp', 'rtmps', 'rtmpt', 'rtmpe'],
  srt: ['srt'],
  rtsp: ['rtsp', 'rtsps'],
  hls: ['http', 'https'],
  http: ['http', 'https'],
  udp: ['udp']
}

export const SECRET_PARAMS = /^(passphrase|token|key|password|pass|secret|auth|signature|sig|streamkey)$/i

/** Đoán giao thức từ URL (dùng để gợi ý trong UI). null nếu scheme không được hỗ trợ. */
export function detectProtocol(url: string): StreamProtocol | null {
  const m = /^\s*([a-z][a-z0-9+.-]*):\/\//i.exec(url)
  if (!m) return null
  const scheme = m[1].toLowerCase()
  if (STREAM_SCHEMES.rtmp.includes(scheme)) return 'rtmp'
  if (scheme === 'srt') return 'srt'
  if (STREAM_SCHEMES.rtsp.includes(scheme)) return 'rtsp'
  if (scheme === 'udp') return 'udp'
  if (scheme === 'http' || scheme === 'https') return /\.m3u8(?:$|[?#])/i.test(url) ? 'hls' : 'http'
  return null
}

export function splitQuery(url: string): { base: string; pairs: Array<[string, string]> } {
  const i = url.indexOf('?')
  if (i < 0) return { base: url, pairs: [] }
  const pairs = url
    .slice(i + 1)
    .split('&')
    .filter(Boolean)
    .map((p): [string, string] => {
      const e = p.indexOf('=')
      return e < 0 ? [p, ''] : [p.slice(0, e), p.slice(e + 1)]
    })
  return { base: url.slice(0, i), pairs }
}

export const joinQuery = (base: string, pairs: Array<[string, string]>): string =>
  pairs.length ? `${base}?${pairs.map(([k, v]) => `${k}=${v}`).join('&')}` : base

/** Che khoá/mật khẩu trong một URL (dùng khi hiển thị trên UI/log). */
export function maskStreamUrl(url: string): string {
  let out = url.replace(/^([a-z][a-z0-9+.-]*:\/\/[^/@:?#\s]*:)[^@/?#\s]*@/i, '$1***@')
  const { base, pairs } = splitQuery(out)
  const masked = pairs.map(([k, v]): [string, string] => (SECRET_PARAMS.test(k) && v ? [k, '***'] : [k, v]))
  out = joinQuery(base, masked)
  const q = out.indexOf('?')
  const pathPart = q < 0 ? out : out.slice(0, q)
  const rest = q < 0 ? '' : out.slice(q)
  const m = /^(rtmp[a-z]*:\/\/[^/]+\/(?:[^/]+\/)+)([^/]+)$/i.exec(pathPart)
  if (m) return `${m[1]}***${rest}`
  return out
}


// ------------------------------------------------------ Preload (dùng ở preload/index.ts)
/** Phần tối thiểu của ipcRenderer mà createRemoteInputsApi cần (shared không import electron). */
export interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<any>
  on(channel: string, listener: (event: { ports: unknown[] }, ...args: any[]) => void): unknown
  removeListener(channel: string, listener: (...args: any[]) => void): unknown
}

/**
 * Tạo `window.mtmix.remote`. `postToMainWorld` mặc định là window.postMessage — preload dùng nó để chuyển
 * MessagePort khung hình của input Trình duyệt sang renderer (contextBridge không truyền được port).
 */
export function createRemoteInputsApi(
  ipc: IpcRendererLike,
  postToMainWorld: (message: unknown, ports: unknown[]) => void = (m, p) =>
    (globalThis as unknown as { postMessage(m: unknown, origin: string, t: unknown[]): void }).postMessage(m, '*', p),
  /** Đăng ký nhận khung GPU từ main (preload: electron.sharedTexture.setSharedTextureReceiver). Thiếu = không có đường GPU. */
  registerTextureSink?: (dispatch: BrowserTextureReceiver) => void
): RemoteInputsApi {
  let textureReceiver: BrowserTextureReceiver | null = null
  registerTextureSink?.(async (tex, meta) => {
    if (textureReceiver) await textureReceiver(tex, meta)
    else tex.release() // chưa ai nhận: trả texture để main không cạn
  })
  const subscribe = <T>(channel: string, cb: (v: T) => void): (() => void) => {
    const l = (_e: unknown, v: T): void => cb(v)
    ipc.on(channel, l)
    return () => void ipc.removeListener(channel, l)
  }
  ipc.on(REMOTE_IPC.browserPort, (e, msg: { id: string }) => {
    const m: BrowserPortMsg = { channel: BROWSER_PORT_MESSAGE, id: msg.id }
    postToMainWorld(m, e.ports)
  })
  return {
    stream: {
      start: (c) => ipc.invoke(REMOTE_IPC.streamStart, c),
      stop: (id) => ipc.invoke(REMOTE_IPC.streamStop, id),
      onData: (cb) => subscribe(REMOTE_IPC.streamData, cb),
      onStatus: (cb) => subscribe(REMOTE_IPC.streamStatus, cb)
    },
    browser: {
      start: (c) => ipc.invoke(REMOTE_IPC.browserStart, c),
      update: (c) => ipc.invoke(REMOTE_IPC.browserUpdate, c),
      stop: (id) => ipc.invoke(REMOTE_IPC.browserStop, id),
      reload: (id) => ipc.invoke(REMOTE_IPC.browserReload, id),
      interact: (id) => ipc.invoke(REMOTE_IPC.browserInteract, id),
      pickHtml: () => ipc.invoke(REMOTE_IPC.browserPickHtml),
      armAudio: (id) => ipc.invoke(REMOTE_IPC.browserAudioArm, id),
      ...(registerTextureSink ? { setTextureReceiver: (cb: BrowserTextureReceiver) => void (textureReceiver = cb) } : {})
    },
    powerpoint: {
      pick: () => ipc.invoke(REMOTE_IPC.pptPick),
      export: (path) => ipc.invoke(REMOTE_IPC.pptExport, path),
      live: {
        start: (id, path, slide) => ipc.invoke(REMOTE_IPC.pptLiveStart, id, path, slide),
        command: (id, cmd) => ipc.invoke(REMOTE_IPC.pptLiveCommand, id, cmd),
        stop: (id) => ipc.invoke(REMOTE_IPC.pptLiveStop, id),
        onFrame: (cb) => subscribe(REMOTE_IPC.pptLiveFrame, cb),
        onState: (cb) => subscribe(REMOTE_IPC.pptLiveState, cb)
      }
    }
  }
}
