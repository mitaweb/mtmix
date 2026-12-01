/** Kiểu dùng chung cho ghi hình / stream (main <-> renderer). */

export interface RecordSettings {
  /** Thư mục lưu file (mặc định Videos/MTMix). */
  folder: string
  /** Mẫu tên file, token: yyyy MM dd HH mm ss. VD "MTMix-yyyyMMdd-HHmmss". */
  fileNamePattern: string
}

export interface StreamSettings {
  /** VD rtmp://a.rtmp.youtube.com/live2 */
  url: string
  key: string
  videoKbps: number
  audioKbps: number
}

export type OutputStatus = 'idle' | 'starting' | 'live' | 'stopping' | 'error'

export interface OutputState {
  status: OutputStatus
  startedAt?: number
  error?: string
  /** 30 dòng log ffmpeg gần nhất (đã che stream key). */
  logTail: string[]
  bitrateKbps?: number
  fps?: number
  speed?: number
}

/** Cài đặt main process cung cấp cho output module. */
export interface OutputSettings {
  record: RecordSettings
  stream: StreamSettings
  /** Đường dẫn ffmpeg do người dùng chọn (ghi đè PATH). */
  ffmpegPath?: string
}

export interface OutputStartResult {
  ok: boolean
  error?: string
  /** Đường dẫn file mp4 (chỉ khi ghi hình). */
  path?: string
}

export const OUTPUT_IPC = {
  recordStart: 'record:start', // invoke -> OutputStartResult
  recordChunk: 'record:chunk', // send (Uint8Array)
  recordStop: 'record:stop', // invoke -> OutputState
  recordStatus: 'record:status', // main -> renderer: OutputState
  streamStart: 'stream:start',
  streamChunk: 'stream:chunk',
  streamStop: 'stream:stop',
  streamStatus: 'stream:status'
} as const

/** Codec của luồng MediaRecorder đưa vào ffmpeg (main đánh hơi từ chunk đầu tiên) để chọn copy hay transcode. */
export interface InputInfo {
  video: 'h264' | 'vp8' | 'vp9' | 'av1' | 'unknown'
  audio: 'aac' | 'opus' | 'unknown'
}
