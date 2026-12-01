// Các loại input bổ sung (mô phỏng danh sách "Add Input" của vMix).
// Gộp vào InputConfig/InputKind trong types.ts bằng: `| ExtraInputConfig` và `| ExtraInputKind`.

import type { InputAudio } from './types'

interface ExtraBase {
  id: string
  name: string
  audio: InputAudio
}

/** Danh sách phát: nhiều tệp video/âm thanh, một phần tử <video> dùng lại. */
export interface ListInput extends ExtraBase {
  kind: 'list'
  paths: string[]
  /** Mục đang phát (source ghi ngược lại qua patchInput khi tự chuyển). */
  index: number
  playing: boolean
  /** Lặp lại cả danh sách. */
  loop: boolean
  shuffle: boolean
  /** Hết mục thì tự chuyển mục kế. */
  autoAdvance: boolean
  restartToken: number
  /** Tự phát khi lên Program / overlay; tự dừng khi rời; phát lại từ đầu mỗi lần lên (như video). */
  autoPlay: boolean
  autoPause: boolean
  autoRestart: boolean
  /** Lệnh điều hướng: tăng cmdToken để source thực hiện `cmd` (jump dùng cmdIndex). */
  cmd: 'next' | 'prev' | 'jump'
  cmdIndex: number
  cmdToken: number
}

export interface AudioFileInput extends ExtraBase {
  kind: 'audioFile'
  path: string
  loop: boolean
  playing: boolean
  restartToken: number
  /** Điểm vào / Điểm ra (giây): 0 = từ đầu / tới hết. */
  inSec: number
  outSec: number
}

export interface AudioDeviceInput extends ExtraBase {
  kind: 'audioDevice'
  deviceId: string | null
  deviceLabel: string
  echoCancellation: boolean
  noiseSuppression: boolean
  autoGainControl: boolean
}

export interface PhotosInput extends ExtraBase {
  kind: 'photos'
  paths: string[]
  intervalSec: number
  fadeSec: number
  shuffle: boolean
  loop: boolean
  playing: boolean
  restartToken: number
  /** Lệnh chuyển ảnh: tăng cmdToken để source nhảy sang ảnh kế / trước. */
  cmd: 'next' | 'prev'
  cmdToken: number
}

export interface ColorBarsInput extends ExtraBase {
  kind: 'colorBars'
  /** Tiếng 1 kHz, -20 dBFS. */
  tone: boolean
}

export interface AnimatedImageInput extends ExtraBase {
  kind: 'animatedImage'
  /** animated = GIF/APNG/WebP động (1 tệp); sequence = chuỗi ảnh PNG theo thứ tự. */
  mode: 'animated' | 'sequence'
  path: string
  paths: string[]
  fps: number
  loop: boolean
  playing: boolean
  restartToken: number
}

export interface NormRect {
  x: number
  y: number
  w: number
  h: number
}

export interface VirtualInput extends ExtraBase {
  kind: 'virtual'
  targetId: string | null
  /** Vùng cắt, 0..1 theo khung của input gốc. */
  crop: NormRect
  /** >= 1 */
  zoom: number
  /** -1..1 */
  panX: number
  panY: number
  flipH: boolean
  flipV: boolean
}

export type TitleTemplateKind = 'ticker' | 'clock' | 'countdown' | 'scoreboard'

interface TemplateBase extends ExtraBase {
  kind: 'titleTemplate'
  textColor: string
  backgroundColor: string
}

export interface TickerTemplate extends TemplateBase {
  template: 'ticker'
  text: string
  /** px/giây trên khung tham chiếu rộng 1920. */
  speedPxPerSec: number
  position: 'bottom' | 'top'
  /** Chiều cao thanh theo tỉ lệ chiều cao khung (0.04..0.2). */
  barHeight: number
  showBar: boolean
  playing: boolean
}

export type ClockFormat = 'HH:mm:ss' | 'HH:mm' | 'hh:mm:ss A' | 'hh:mm A'
export interface ClockTemplate extends TemplateBase {
  template: 'clock'
  format: ClockFormat
  /** null = múi giờ máy. */
  utcOffsetMinutes: number | null
  showBackground: boolean
}

export interface CountdownTemplate extends TemplateBase {
  template: 'countdown'
  durationSec: number
  running: boolean
  resetToken: number
  warnColor: string
  warnBelowSec: number
  label: string
}

export interface ScoreboardTemplate extends TemplateBase {
  template: 'scoreboard'
  homeName: string
  awayName: string
  homeScore: number
  awayScore: number
  period: string
  clockMode: 'up' | 'down'
  /** Giá trị đồng hồ khi reset (giây). */
  clockStartSec: number
  clockRunning: boolean
  clockResetToken: number
  accentColor: string
}

export type TitleTemplateInput = TickerTemplate | ClockTemplate | CountdownTemplate | ScoreboardTemplate

export type ExtraInputConfig =
  | ListInput
  | AudioFileInput
  | AudioDeviceInput
  | PhotosInput
  | ColorBarsInput
  | AnimatedImageInput
  | VirtualInput
  | TitleTemplateInput

export type ExtraInputKind = ExtraInputConfig['kind']

const AUDIO_DEFAULT: InputAudio = { gainDb: 0, muted: false, followVideo: false }

/** Cấu hình mặc định khi thêm input mới (đúng vai trò hàm tạo input mặc định trong store). */
export function defaultExtraInput(kind: ExtraInputKind, id: string, name: string): ExtraInputConfig {
  const base = { id, name, audio: { ...AUDIO_DEFAULT } }
  switch (kind) {
    case 'list':
      return { ...base, kind, paths: [], index: 0, playing: false, loop: true, shuffle: false, autoAdvance: true, restartToken: 0, autoPlay: true, autoPause: true, autoRestart: false, cmd: 'next', cmdIndex: 0, cmdToken: 0 }
    case 'audioFile':
      return { ...base, kind, path: '', loop: false, playing: true, restartToken: 0, inSec: 0, outSec: 0 }
    case 'audioDevice':
      return { ...base, kind, deviceId: null, deviceLabel: '', echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    case 'photos':
      return { ...base, kind, paths: [], intervalSec: 5, fadeSec: 1, shuffle: false, loop: true, playing: true, restartToken: 0, cmd: 'next', cmdToken: 0 }
    case 'colorBars':
      return { ...base, kind, tone: false }
    case 'animatedImage':
      return { ...base, kind, mode: 'animated', path: '', paths: [], fps: 25, loop: true, playing: true, restartToken: 0 }
    case 'virtual':
      return { ...base, kind, targetId: null, crop: { x: 0, y: 0, w: 1, h: 1 }, zoom: 1, panX: 0, panY: 0, flipH: false, flipV: false }
    case 'titleTemplate':
      return defaultTitleTemplate('ticker', id, name)
  }
}

export function defaultTitleTemplate(template: TitleTemplateKind, id: string, name: string): TitleTemplateInput {
  const base = { id, name, audio: { ...AUDIO_DEFAULT }, kind: 'titleTemplate' as const, textColor: '#FFFFFF', backgroundColor: '#141821' }
  switch (template) {
    case 'ticker':
      return { ...base, template, text: 'Tin nóng: nhập nội dung chạy chữ tại đây', speedPxPerSec: 140, position: 'bottom', barHeight: 0.07, showBar: true, playing: true }
    case 'clock':
      return { ...base, template, format: 'HH:mm:ss', utcOffsetMinutes: null, showBackground: true }
    case 'countdown':
      return { ...base, template, durationSec: 300, running: false, resetToken: 0, warnColor: '#EF4444', warnBelowSec: 10, label: '' }
    case 'scoreboard':
      return {
        ...base,
        template,
        homeName: 'ĐỘI NHÀ',
        awayName: 'ĐỘI KHÁCH',
        homeScore: 0,
        awayScore: 0,
        period: 'Hiệp 1',
        clockMode: 'up',
        clockStartSec: 0,
        clockRunning: false,
        clockResetToken: 0,
        accentColor: '#6366F1'
      }
  }
}
