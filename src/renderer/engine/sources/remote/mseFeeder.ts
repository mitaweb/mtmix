import { detectTracks, MSE_CODECS, planBuffer } from './mseBuffer'

const MAX_APPEND_BYTES = 1024 * 1024
const MAX_RECOVERIES = 5

const concat = (parts: Uint8Array[]): Uint8Array => {
  if (parts.length === 1) return parts[0]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.byteLength
  }
  return out
}

/** Vị trí bắt đầu box 'moof' đầu tiên (hết init segment), -1 nếu chưa có. */
function firstMoof(b: Uint8Array): number {
  for (let i = 4; i + 4 <= b.length; i++) {
    if (b[i] === 0x6d && b[i + 1] === 0x6f && b[i + 2] === 0x6f && b[i + 3] === 0x66) return i - 4
  }
  return -1
}

/**
 * Đẩy fragmented MP4 vào <video> qua MediaSource, giữ độ trễ thấp (cắt buffer cũ, tua về mép trực tiếp,
 * phát nhanh nhẹ khi trễ). Mỗi `generation` mới (ffmpeg khởi động lại) dựng lại MediaSource.
 */
export class MseFeeder {
  onError: ((message: string) => void) | null = null
  private ms: MediaSource | null = null
  private sb: SourceBuffer | null = null
  private url: string | null = null
  private generation = -1
  private open = false
  private head: Uint8Array[] = []
  private queue: Uint8Array[] = []
  private initSegment: Uint8Array | null = null
  private recoveries = 0
  private disposed = false
  private readonly timer: ReturnType<typeof setInterval>

  constructor(private readonly video: HTMLVideoElement) {
    this.timer = setInterval(() => this.maintain(), 250)
  }

  push(generation: number, data: Uint8Array): void {
    if (this.disposed) return
    if (generation !== this.generation) {
      this.generation = generation
      this.recoveries = 0
      this.initSegment = null
      this.rebuild([])
    }
    if (!this.sb) {
      this.head.push(data)
      this.tryInit()
      return
    }
    this.queue.push(data)
    this.pump()
  }

  /** Dựng lại MediaSource với cùng init segment (khi <video> báo lỗi giải mã). */
  recover(): void {
    if (this.disposed || !this.initSegment || this.recoveries >= MAX_RECOVERIES) {
      this.onError?.('Không phát được luồng (lỗi giải mã).')
      return
    }
    this.recoveries++
    this.rebuild([this.initSegment])
  }

  dispose(): void {
    this.disposed = true
    clearInterval(this.timer)
    this.teardown()
    this.video.removeAttribute('src')
    this.video.load()
  }

  private rebuild(head: Uint8Array[]): void {
    this.teardown()
    this.head = head
    this.queue = []
    const ms = new MediaSource()
    this.ms = ms
    this.url = URL.createObjectURL(ms)
    ms.addEventListener('sourceopen', () => {
      this.open = true
      this.tryInit()
    })
    this.video.src = this.url
  }

  private teardown(): void {
    this.sb = null
    this.open = false
    if (this.ms?.readyState === 'open') {
      try {
        this.ms.endOfStream()
      } catch {
        /* bỏ qua */
      }
    }
    this.ms = null
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = null
  }

  private tryInit(): void {
    if (!this.open || this.sb || !this.ms || this.head.length === 0) return
    const bytes = concat(this.head)
    const tracks = detectTracks(bytes)
    if (!tracks) return // chưa đủ moov
    const type = MSE_CODECS(tracks.video, tracks.audio)
    if (!MediaSource.isTypeSupported(type)) {
      this.onError?.('Trình phát không hỗ trợ định dạng luồng.')
      return
    }
    if (!this.initSegment) {
      const m = firstMoof(bytes)
      this.initSegment = m > 0 ? bytes.slice(0, m) : bytes
    }
    const sb = this.ms.addSourceBuffer(type)
    sb.addEventListener('updateend', () => {
      this.pump()
      this.maintain()
    })
    sb.addEventListener('error', () => this.onError?.('Lỗi bộ đệm phát luồng.'))
    this.sb = sb
    this.head = []
    this.queue = [bytes]
    this.pump()
  }

  private pump(): void {
    const sb = this.sb
    if (!sb || sb.updating || this.queue.length === 0) return
    const batch: Uint8Array[] = []
    let n = 0
    while (this.queue.length > 0 && n < MAX_APPEND_BYTES) {
      const c = this.queue.shift() as Uint8Array
      batch.push(c)
      n += c.byteLength
    }
    const data = concat(batch)
    try {
      sb.appendBuffer(data as BufferSource)
    } catch (e) {
      if ((e as DOMException).name === 'QuotaExceededError') {
        this.queue.unshift(data)
        this.trimNow()
      } else {
        this.onError?.('Lỗi ghi vào bộ đệm phát.')
      }
    }
  }

  private trimNow(): void {
    const sb = this.sb
    if (!sb || sb.updating || sb.buffered.length === 0) return
    const cur = this.video.currentTime
    const start = sb.buffered.start(0)
    if (cur - 1 > start) sb.remove(start, cur - 1)
  }

  private maintain(): void {
    const sb = this.sb
    const v = this.video
    if (!sb || sb.updating || this.disposed) return
    const ranges: Array<[number, number]> = []
    for (let i = 0; i < sb.buffered.length; i++) ranges.push([sb.buffered.start(i), sb.buffered.end(i)])
    const plan = planBuffer({ currentTime: v.currentTime, buffered: ranges })
    if (plan.seekTo !== null) v.currentTime = plan.seekTo
    if (v.playbackRate !== plan.playbackRate) v.playbackRate = plan.playbackRate
    if (v.paused && ranges.length > 0) void v.play().catch(() => undefined)
    if (plan.removeBefore !== null && plan.removeBefore > ranges[0][0]) {
      try {
        sb.remove(ranges[0][0], plan.removeBefore)
      } catch {
        /* sẽ thử lại ở lần sau */
      }
    }
  }
}
