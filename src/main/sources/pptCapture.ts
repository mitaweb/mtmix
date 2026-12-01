import { spawn } from 'node:child_process'
import { locateFfmpeg } from '../ffmpeg/locate'
import { isShowActive, type PptLiveState } from '../../shared/pptLive'

/**
 * Quay cửa sổ trình chiếu PowerPoint bằng ffmpeg `gfxcapture` (Windows Graphics Capture): lấy được cả khi cửa sổ bị che / nằm sau MTMix,
 * 30 fps mượt. (desktopCapturer của Chromium quay cửa sổ PowerPoint bằng GDI chỉ ~1 fps nên không dùng được.)
 * gfxcapture chỉ phát khung khi nội dung đổi, nên không dùng bộ lọc fps / mã hoá có độ trễ: mỗi khung đổi được mã hoá
 * ngay thành một ảnh JPEG; renderer giữ khung mới nhất cho tới khi có khung kế.
 */
export function buildGfxCaptureArgs(hwnd: number, fps = 30, quality = 4): string[] {
  const h = Math.floor(hwnd)
  if (!Number.isFinite(h) || h <= 0) throw new Error('hwnd không hợp lệ')
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `gfxcapture=hwnd=${h}:capture_cursor=0:display_border=0:max_framerate=${Math.max(1, Math.floor(fps))},hwdownload,format=bgra`,
    '-fps_mode',
    'passthrough',
    '-c:v',
    'mjpeg',
    '-q:v',
    String(quality),
    '-pix_fmt',
    'yuvj420p',
    '-f',
    'image2pipe',
    '-flush_packets',
    '1',
    'pipe:1'
  ]
}

/** Tách luồng MJPEG thành từng ảnh JPEG (SOI FFD8 ... EOI FFD9; trong dữ liệu mã hoá FF luôn đi kèm 00 nên EOI không bị trùng). */
export class JpegSplitter {
  private buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk
    const out: Buffer[] = []
    for (;;) {
      const start = this.buf.indexOf(Buffer.from([0xff, 0xd8]))
      if (start < 0) {
        this.buf = Buffer.alloc(0)
        break
      }
      const end = this.buf.indexOf(Buffer.from([0xff, 0xd9]), start + 2)
      if (end < 0) {
        this.buf = start > 0 ? this.buf.subarray(start) : this.buf
        break
      }
      out.push(Buffer.from(this.buf.subarray(start, end + 2)))
      this.buf = this.buf.subarray(end + 2)
    }
    return out
  }
}

export interface CaptureProc {
  onStdout(cb: (chunk: Buffer) => void): void
  onExit(cb: () => void): void
  kill(): void
}
export type SpawnCapture = (ffmpegPath: string, args: string[]) => CaptureProc

const defaultSpawn: SpawnCapture = (path, args) => {
  const child = spawn(path, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  return {
    onStdout: (cb) => void child.stdout.on('data', cb),
    onExit: (cb) => {
      child.on('exit', cb)
      child.on('error', cb)
    },
    kill: () => void child.kill()
  }
}

export interface PptCaptureDeps {
  sendFrame: (id: string, jpeg: Uint8Array) => void
  /** Yêu cầu PowerPoint vẽ lại cửa sổ (ép WGC phát khung đang bị giữ lại). */
  nudge: (id: string) => void
  getFfmpegPath: () => string | undefined
  spawn?: SpawnCapture
  locate?: (userPath?: string) => Promise<string>
  retryMs?: number
  /** Im lặng bao lâu (ms) thì nudge. */
  idleMs?: number
}

interface Job {
  hwnd: number
  proc: CaptureProc | null
  wanted: boolean
  retries: number
  idleTimer: ReturnType<typeof setTimeout> | null
  ignoreUntil: number
  timers: Array<ReturnType<typeof setTimeout>>
}

/** Mỗi input PowerPoint đang chiếu = một tiến trình ffmpeg quay cửa sổ của nó. Gọi sync() với mỗi trạng thái mới. */
export class PptCapture {
  private readonly jobs = new Map<string, Job>()
  private readonly doSpawn: SpawnCapture
  private readonly locate: (userPath?: string) => Promise<string>

  constructor(private readonly deps: PptCaptureDeps) {
    this.doSpawn = deps.spawn ?? defaultSpawn
    this.locate = deps.locate ?? ((p) => locateFfmpeg(p))
  }

  sync(s: PptLiveState): void {
    const job = this.jobs.get(s.id)
    if (!isShowActive(s) || s.hwnd <= 0) {
      if (job) this.stop(s.id)
      return
    }
    if (job && job.hwnd === s.hwnd) return
    if (job) this.stop(s.id)
    void this.start(s.id, s.hwnd)
  }

  stop(id: string): void {
    const job = this.jobs.get(id)
    if (!job) return
    job.wanted = false
    this.jobs.delete(id)
    if (job.idleTimer) clearTimeout(job.idleTimer)
    job.timers.forEach(clearTimeout)
    job.proc?.kill()
  }

  stopAll(): void {
    for (const id of [...this.jobs.keys()]) this.stop(id)
  }

  private async start(id: string, hwnd: number): Promise<void> {
    const job: Job = { hwnd, proc: null, wanted: true, retries: 0, idleTimer: null, ignoreUntil: 0, timers: [] }
    this.jobs.set(id, job)
    let path: string
    try {
      path = await this.locate(this.deps.getFfmpegPath()?.trim() || undefined)
    } catch {
      this.jobs.delete(id)
      return
    }
    this.run(id, job, path)
  }

  private armIdle(id: string, job: Job): void {
    // Khung ngay sau một lần nudge chính là khung được giải phóng: không nudge tiếp (tránh vòng lặp vô hạn).
    if (Date.now() < job.ignoreUntil) {
      job.ignoreUntil = 0
      return
    }
    if (job.idleTimer) clearTimeout(job.idleTimer)
    job.idleTimer = setTimeout(() => {
      if (!job.wanted) return
      job.ignoreUntil = Date.now() + 400
      this.deps.nudge(id)
    }, this.deps.idleMs ?? 100)
  }

  private run(id: string, job: Job, path: string): void {
    if (!job.wanted) return
    const splitter = new JpegSplitter()
    const proc = this.doSpawn(path, buildGfxCaptureArgs(job.hwnd))
    job.proc = proc
    proc.onStdout((chunk) => {
      for (const jpeg of splitter.push(chunk)) {
        this.deps.sendFrame(id, jpeg)
        this.armIdle(id, job)
      }
    })
    // gfxcapture không phát khung nào khi cửa sổ tĩnh và luôn giữ lại khung mới nhất cho tới khi có khung kế:
    // nudge sau khi khởi động và sau mỗi đợt thay đổi để khung cuối thực sự được đưa ra.
    for (const ms of [1200, 2200]) job.timers.push(setTimeout(() => job.wanted && this.deps.nudge(id), ms))
    proc.onExit(() => {
      if (!job.wanted || this.jobs.get(id) !== job) return
      // Thoát bất ngờ khi vẫn đang chiếu: thử lại vài lần.
      if (job.retries++ < 5) setTimeout(() => this.run(id, job, path), this.deps.retryMs ?? 1000)
    })
  }
}
