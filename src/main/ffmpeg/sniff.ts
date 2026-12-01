import type { InputInfo } from '../../shared/output'

/** MediaRecorder writes the codec ids in the init segment, within the first few KB of the stream. */
const SNIFF_BYTES = 16 * 1024

const VIDEO_MARKERS: ReadonlyArray<readonly [string, InputInfo['video']]> = [
  ['V_MPEG4/ISO/AVC', 'h264'],
  ['avc1', 'h264'],
  ['avc3', 'h264'],
  ['V_VP8', 'vp8'],
  ['V_VP9', 'vp9'],
  ['vp09', 'vp9'],
  ['V_AV1', 'av1'],
  ['av01', 'av1']
]

const AUDIO_MARKERS: ReadonlyArray<readonly [string, InputInfo['audio']]> = [
  ['A_OPUS', 'opus'],
  ['Opus', 'opus'],
  ['mp4a', 'aac'],
  ['A_AAC', 'aac']
]

/**
 * Which codecs the start of a MediaRecorder stream carries (fMP4 init segment or WebM/Matroska header).
 * Pass the concatenation of the first chunks: the init segment is split across several of them
 * (e.g. 'ftyp' alone, or a 1-byte webm first chunk). Returns 'unknown' while undecided.
 */
export function sniffInput(chunk: Uint8Array): InputInfo {
  const all = Buffer.from(chunk.buffer, chunk.byteOffset, Math.min(chunk.byteLength, SNIFF_BYTES))
  // mp4: ftyp brands may list codec names (e.g. avc1) that say nothing about the tracks; the codecs live under moov.
  const moov = all.indexOf('moov', 0, 'latin1')
  const isMp4 = all.indexOf('ftyp', 0, 'latin1') >= 0 && all.indexOf('ftyp', 0, 'latin1') <= 8
  if (isMp4 && moov < 0) return { video: 'unknown', audio: 'unknown' }
  const head = moov >= 0 ? all.subarray(moov) : all
  const first = <T>(markers: ReadonlyArray<readonly [string, T]>, none: T): T => {
    let best: T = none
    let bestAt = Infinity
    for (const [m, v] of markers) {
      const at = head.indexOf(m, 0, 'latin1')
      if (at >= 0 && at < bestAt) {
        best = v
        bestAt = at
      }
    }
    return best
  }
  return { video: first(VIDEO_MARKERS, 'unknown'), audio: first(AUDIO_MARKERS, 'unknown') }
}

export interface InputGateOptions {
  /** Số chunk tối đa chờ trước khi bỏ cuộc (mặc định 12 ~ 3 s với timeslice 250 ms). */
  maxChunks?: number
  /** Số byte tối đa chờ (mặc định 4 MiB). */
  maxBytes?: number
}

/**
 * Giữ các chunk đầu của MediaRecorder cho tới khi biết codec (init segment trải trên nhiều chunk),
 * rồi gọi onReady(info, mọi chunk đã giữ theo thứ tự) đúng một lần. Sau đó `open` = true và chunk đi thẳng.
 */
export class InputGate {
  private chunks: Uint8Array[] = []
  private bytes = 0
  private done = false
  private readonly maxChunks: number
  private readonly maxBytes: number

  constructor(
    private readonly onReady: (info: InputInfo, buffered: Uint8Array[]) => void,
    opts: InputGateOptions = {}
  ) {
    this.maxChunks = opts.maxChunks ?? 12
    this.maxBytes = opts.maxBytes ?? 4 * 1024 * 1024
  }

  get open(): boolean {
    return this.done
  }

  /** Trả về true nếu chunk đã được giữ lại (gate chưa mở) -> người gọi không được ghi nó trực tiếp. */
  push(chunk: Uint8Array): boolean {
    if (this.done) return false
    this.chunks.push(chunk)
    this.bytes += chunk.byteLength
    const info = sniffInput(Buffer.concat(this.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, Math.min(c.byteLength, SNIFF_BYTES)))))
    if (info.video !== 'unknown' || this.chunks.length >= this.maxChunks || this.bytes >= this.maxBytes) this.release(info)
    return true
  }

  /** Kết thúc sớm: nhả những gì đã giữ với codec đoán được (hoặc unknown). */
  flush(): void {
    if (this.done || this.chunks.length === 0) return
    this.release(sniffInput(Buffer.concat(this.chunks)))
  }

  private release(info: InputInfo): void {
    this.done = true
    const buffered = this.chunks
    this.chunks = []
    this.bytes = 0
    this.onReady(info, buffered)
  }
}
