// Kiểu dùng chung giữa main / preload / renderer.

import { cloneDefaultBindings, type Binding } from './shortcuts'
import type { ExtraInputConfig, ExtraInputKind } from './inputKinds2'
import type { OutputStartResult, OutputState } from './output'
import type { PerfLoad, RendererPerf } from './perf'
import type { UpdaterInfo, UpdateState } from './update'
import type { RemoteInputConfig, RemoteInputKind, RemoteInputsApi } from './remoteInputs'

export type InputKind = 'camera' | 'screen' | 'video' | 'image' | 'color' | 'title' | ExtraInputKind | RemoteInputKind
export type TransitionType = 'cut' | 'fade' | 'wipe' | 'slide' | 'zoom'

export const OVERLAY_COUNT = 4
export type OverlayChannel = 0 | 1 | 2 | 3 // hiển thị là kênh 1–4

/** Cấu hình âm thanh mỗi input (AudioMixer đọc). */
export interface InputAudio {
  /** dB, hữu hạn (để lưu JSON được); <= -90 nghĩa là im lặng. */
  gainDb: number
  muted: boolean
  followVideo: boolean
}

interface InputBase {
  id: string
  name: string
  audio: InputAudio
}

export interface ColorInput extends InputBase {
  kind: 'color'
  color: string
}
export interface ImageInput extends InputBase {
  kind: 'image'
  path: string
}
export interface VideoInput extends InputBase {
  kind: 'video'
  path: string
  loop: boolean
  playing: boolean
  /** Tăng mỗi lần bấm "Phát lại" để source tua về 0. */
  restartToken: number
  /** Tự phát khi lên Program / overlay (đầu transition). */
  autoPlay: boolean
  /** Tự dừng (giữ vị trí) khi rời Program và không còn overlay nào bật. */
  autoPause: boolean
  /** Mỗi lần lên Program phát lại từ đầu thay vì tiếp tục. */
  autoRestart: boolean
  /** Điểm vào / Điểm ra (giây): 0 = từ đầu / tới hết. */
  inSec: number
  outSec: number
}
export type TitleLayout = 'lower-third' | 'center'
export interface TitleInput extends InputBase {
  kind: 'title'
  title: string
  subtitle: string
  textColor: string
  accentColor: string
  backgroundColor: string
  layout: TitleLayout
}
export interface CameraInput extends InputBase {
  kind: 'camera'
  videoDeviceId: string | null
  audioDeviceId: string | null
}
export interface ScreenInput extends InputBase {
  kind: 'screen'
  sourceId: string | null
  sourceName: string | null
}

export type InputConfig =
  | ColorInput
  | ImageInput
  | VideoInput
  | TitleInput
  | CameraInput
  | ScreenInput
  | ExtraInputConfig
  | RemoteInputConfig

export interface OverlaySlot {
  inputId: string | null
  on: boolean
}

export interface ScreenSourceInfo {
  id: string
  name: string
  displayId: string
  kind: 'screen' | 'window'
  thumbnail: string // data URL
}

export interface StreamSettings {
  url: string
  key: string // lưu cục bộ, KHÔNG ghi vào file dự án
  bitrateKbps: number
  audioKbps: number
}

export interface AppSettings {
  ffmpegPath: string // rỗng = tìm trên PATH
  recordDir: string // rỗng = Videos/MTMix
  /** Mẫu tên file ghi hình, token yyyy MM dd HH mm ss. */
  recordPattern: string
  stream: StreamSettings
  /** Phím tắt (theo máy, không nằm trong dự án). */
  shortcuts: Binding[]
  /** Tự kiểm tra bản cập nhật (yên lặng) sau khi mở app. */
  autoCheckUpdates: boolean
  /** Tự xuất Program ra màn hình 2 khi được cắm (và khi mở app nếu đã cắm sẵn). */
  autoOutputSecondary: boolean
  /** Ghi nhật ký hiệu năng (JSON lines) để tìm nguyên nhân giật. */
  perfLog: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  ffmpegPath: '',
  recordDir: '',
  recordPattern: 'MTMix-yyyyMMdd-HHmmss',
  stream: { url: 'rtmp://localhost/live', key: '', bitrateKbps: 4500, audioKbps: 160 },
  shortcuts: cloneDefaultBindings(),
  autoCheckUpdates: true,
  autoOutputSecondary: true,
  perfLog: true
}

export type MediaKind = 'image' | 'video' | 'audio'

export interface OutputApi {
  start(): Promise<OutputStartResult>
  stop(): Promise<OutputState>
  /** Gửi một chunk WebM / MP4 (H.264) (phải start() trước; chunk đầu mang header). */
  chunk(bytes: Uint8Array): void
  /** Đăng ký nhận trạng thái; trả về hàm huỷ đăng ký. */
  onStatus(cb: (s: OutputState) => void): () => void
}

/** Màn hình vật lý để mở cửa sổ Program output. */
export interface DisplayInfo {
  id: number
  label: string
  bounds: { x: number; y: number; width: number; height: number }
  primary: boolean
}

/** Phím toàn cục không đăng ký được (đã bị ứng dụng khác giữ, không hợp lệ...). */
export interface GlobalShortcutIssue {
  id: string
  keys: string
  reason: string
}

export interface GlobalShortcutStatus {
  registered: string[]
  failed: GlobalShortcutIssue[]
}

/** Cập nhật qua GitHub Releases (main process lo kiểm tra / tải / cài). */
export interface UpdaterApi {
  getInfo(): Promise<UpdaterInfo>
  check(): Promise<UpdateState>
  /** Tải + kiểm tra bản mới; trả về trạng thái cuối (ready hoặc error). */
  download(): Promise<UpdateState>
  cancel(): void
  /** Thoát app và chạy bước cài (chỉ khi state là 'ready'). */
  install(): Promise<{ ok: boolean; error?: string }>
  onState(cb: (s: UpdateState) => void): () => void
}

export interface ShortcutsApi {
  /** Hộp thoại lưu tệp .json; trả đường dẫn hoặc null nếu huỷ. */
  exportFile(json: string): Promise<string | null>
  /** Hộp thoại mở tệp .json; trả nội dung hoặc null nếu huỷ. */
  importFile(): Promise<string | null>
  /** Tạm huỷ phím toàn cục (khi đang ghi một tổ hợp phím) để bắt được chính tổ hợp đó. */
  setSuspended(suspended: boolean): void
  /** Thử xem phím có đăng ký toàn cục được không (ứng dụng khác có đang giữ phím không). */
  probe(keys: string): Promise<{ ok: boolean; reason?: string }>
  getGlobalStatus(): Promise<GlobalShortcutStatus>
  onGlobalStatus(cb: (s: GlobalShortcutStatus) => void): () => void
  /** Main báo một phím tắt toàn cục (theo id) vừa được bấm. */
  onGlobalTrigger(cb: (bindingId: string) => void): () => void
}

/** Nhật ký hiệu năng: renderer gửi mẫu mỗi giây, main báo lại khi phát hiện giật. */
export interface PerfApi {
  sendSample(sample: RendererPerf): void
  /** Main báo một lần giật (nguyên nhân cập nhật thêm khi chụp xong tiến trình nặng). */
  onStall(cb: (e: PerfStallEvent) => void): () => void
  /** Mở thư mục nhật ký trong Explorer. */
  openLogDir(): Promise<string>
  /** Tải CPU / RAM mỗi giây (MTMix và toàn máy) cho thanh trạng thái. */
  onStats(cb: (l: PerfLoad) => void): () => void
}

export interface PerfStallEvent {
  /** Thời điểm (ms epoch) của lần giật. */
  at: number
  /** true: lần giật mới; false: chỉ bổ sung nguyên nhân cho lần giật trước. */
  isNew: boolean
  causes: string[]
}

/** API typed expose qua preload: window.mtmix */
export interface MtmixApi {
  platform: string
  openMediaFiles(kind: MediaKind): Promise<string[]>
  listScreenSources(): Promise<ScreenSourceInfo[]>
  getSettings(): Promise<AppSettings>
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  /** Lưu dự án. path null hoặc saveAs → hộp thoại. Trả về đường dẫn hoặc null nếu huỷ. */
  saveProject(json: string, path: string | null, saveAs?: boolean): Promise<string | null>
  openProject(): Promise<{ path: string; json: string } | null>
  chooseDirectory(): Promise<string | null>
  /** Chọn thư mục và trả về các tệp ảnh trong đó (sắp xếp tự nhiên). Rỗng nếu huỷ. */
  pickImageFolder(): Promise<string[]>
  record: OutputApi
  stream: OutputApi
  /** Báo cho main biết dự án có thay đổi chưa lưu (để hỏi khi đóng cửa sổ). */
  setDirty(dirty: boolean): void
  /** Báo main đang Ghi / Stream: chặn máy ngủ và nâng ưu tiên tiến trình trong lúc live. */
  setLive(active: boolean): void
  /** Main yêu cầu lưu rồi đóng (người dùng chọn "Lưu" khi thoát); trả về hàm huỷ đăng ký. */
  onSaveThenClose(cb: () => void): () => void
  /** Cửa sổ chính bị thu nhỏ / ẩn (false) hay hiện lại (true): giao diện ngừng vẽ Preview + thumbnail khi không ai nhìn. */
  onWindowVisible(cb: (visible: boolean) => void): () => void
  /** Đóng cửa sổ ngay, không hỏi lại. */
  closeNow(): void
  /** Danh sách màn hình cho cửa sổ output fullscreen. */
  listDisplays(): Promise<DisplayInfo[]>
  /** Main báo cấu hình màn hình đổi (cắm / rút / đổi độ phân giải), đã debounce; trả về hàm huỷ đăng ký. */
  onDisplaysChanged(cb: (displays: DisplayInfo[]) => void): () => void
  /** Đổi đường dẫn file cục bộ thành URL mà renderer đọc được. */
  fileUrl(path: string): string
  /** Input từ xa: luồng mạng, trình duyệt web, PowerPoint (main process). */
  remote: RemoteInputsApi
  shortcuts: ShortcutsApi
  updater: UpdaterApi
  perf: PerfApi
}
