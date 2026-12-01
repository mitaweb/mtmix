import { EventEmitter } from 'node:events'
import { spawn as nodeSpawn } from 'node:child_process'
import type { OutputState } from '../../shared/output'
import { isFatalError, maskSecret, parseFfmpegProgress } from './progress'

/** Phần tối thiểu của ChildProcess mà session dùng (để fake trong test). */
export interface ChildLike {
  stdin: {
    write(chunk: Uint8Array, cb?: (err?: Error | null) => void): boolean
    end(): void
    once(event: 'drain', cb: () => void): unknown
    on(event: 'error', cb: (err: Error) => void): unknown
    destroyed?: boolean
  } | null
  stderr: { on(event: 'data', cb: (chunk: Uint8Array | string) => void): unknown } | null
  on(event: 'exit', cb: (code: number | null, signal: string | null) => void): unknown
  on(event: 'error', cb: (err: Error) => void): unknown
  kill(signal?: string): boolean
}

export type SpawnFn = (cmd: string, args: string[]) => ChildLike

export interface FfmpegSessionOptions {
  ffmpegPath: string
  /** Chuỗi cần che trong log (stream key). */
  secret?: string
  spawn?: SpawnFn
  /** Trần hàng đợi khi ffmpeg xử lý chậm (byte). Mặc định 64 MiB. */
  maxQueueBytes?: number
  /** Chờ ffmpeg thoát sau khi đóng stdin trước khi kill (ms). Mặc định 10000. */
  stopTimeoutMs?: number
  now?: () => number
}

const LOG_TAIL = 30

const defaultSpawn: SpawnFn = (cmd, args) =>
  nodeSpawn(cmd, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }) as unknown as ChildLike

/**
 * Một tiến trình ffmpeg đọc từ stdin. Events: 'state' (OutputState).
 * idle -> starting -> live (khi có dòng thống kê đầu tiên) -> stopping -> idle | error.
 */
export class FfmpegSession extends EventEmitter {
  private child: ChildLike | null = null
  private state: OutputState = { status: 'idle', logTail: [] }
  private queue: Uint8Array[] = []
  private queuedBytes = 0
  private waitingDrain = false
  private endRequested = false
  private exited: Promise<void> = Promise.resolve()
  private resolveExit: (() => void) | null = null
  private stderrBuf = ''
  private killTimer: ReturnType<typeof setTimeout> | null = null
  private readonly spawnFn: SpawnFn
  private readonly maxQueue: number
  private readonly stopTimeout: number
  private readonly now: () => number

  constructor(private readonly opts: FfmpegSessionOptions) {
    super()
    this.spawnFn = opts.spawn ?? defaultSpawn
    this.maxQueue = opts.maxQueueBytes ?? 64 * 1024 * 1024
    this.stopTimeout = opts.stopTimeoutMs ?? 10_000
    this.now = opts.now ?? Date.now
  }

  getState(): OutputState {
    return { ...this.state, logTail: [...this.state.logTail] }
  }

  get active(): boolean {
    return this.state.status === 'starting' || this.state.status === 'live'
  }

  start(args: string[]): void {
    if (this.child || this.active) throw new Error('Phiên ffmpeg đang chạy')
    this.queue = []
    this.queuedBytes = 0
    this.waitingDrain = false
    this.endRequested = false
    this.stderrBuf = ''
    this.state = { status: 'starting', startedAt: this.now(), logTail: [] }
    this.exited = new Promise((r) => (this.resolveExit = r))
    let child: ChildLike
    try {
      child = this.spawnFn(this.opts.ffmpegPath, args)
    } catch (e) {
      this.fail(`Không chạy được ffmpeg: ${(e as Error).message}`)
      this.finishExit()
      return
    }
    this.child = child
    child.stdin?.on('error', () => {
      /* EPIPE khi ffmpeg đã thoát; trạng thái do 'exit' quyết định */
    })
    child.stderr?.on('data', (d) => this.onStderr(typeof d === 'string' ? d : Buffer.from(d).toString('utf8')))
    child.on('error', (err) => {
      this.fail(`Không chạy được ffmpeg: ${err.message}`)
      this.child = null
      this.finishExit()
    })
    child.on('exit', (code) => this.onExit(code))
    this.emitState()
  }

  write(chunk: Uint8Array): void {
    if (!this.child || this.endRequested || !this.active) return
    if (this.waitingDrain) {
      this.enqueue(chunk)
      return
    }
    this.rawWrite(chunk)
  }

  /** Đóng stdin nhẹ nhàng (flush hàng đợi), chờ ffmpeg thoát; quá hạn thì kill. */
  async stop(): Promise<void> {
    const child = this.child
    if (!child) return
    if (this.state.status !== 'stopping' && this.state.status !== 'error') {
      this.state = { ...this.state, status: 'stopping' }
      this.emitState()
    }
    this.endRequested = true
    if (!this.waitingDrain && this.queue.length === 0) this.endStdin()
    this.killTimer = setTimeout(() => {
      this.pushLog('ffmpeg không thoát kịp, buộc dừng.')
      child.kill('SIGKILL')
    }, this.stopTimeout)
    await this.exited
  }

  private rawWrite(chunk: Uint8Array): void {
    const stdin = this.child?.stdin
    if (!stdin || stdin.destroyed) return
    const ok = stdin.write(chunk)
    if (!ok) {
      this.waitingDrain = true
      stdin.once('drain', () => this.onDrain())
    }
  }

  private enqueue(chunk: Uint8Array): void {
    this.queue.push(chunk)
    this.queuedBytes += chunk.byteLength
    if (this.queuedBytes > this.maxQueue) {
      this.fail('ffmpeg xử lý quá chậm so với tốc độ ghi (hàng đợi đầy). Hãy giảm bitrate hoặc độ phân giải.')
      this.queue = []
      this.queuedBytes = 0
      this.child?.kill('SIGKILL')
    }
  }

  private onDrain(): void {
    this.waitingDrain = false
    while (this.queue.length > 0 && !this.waitingDrain) {
      const c = this.queue.shift() as Uint8Array
      this.queuedBytes -= c.byteLength
      this.rawWrite(c)
    }
    if (this.queue.length === 0 && this.endRequested && !this.waitingDrain) this.endStdin()
  }

  private endStdin(): void {
    try {
      this.child?.stdin?.end()
    } catch {
      /* đã đóng */
    }
  }

  private onStderr(text: string): void {
    this.stderrBuf += text
    const parts = this.stderrBuf.split(/[\r\n]+/)
    this.stderrBuf = parts.pop() ?? ''
    for (const raw of parts) {
      if (raw.trim()) this.onLine(raw.trim())
    }
  }

  private onLine(rawLine: string): void {
    const line = maskSecret(rawLine, this.opts.secret ?? '')
    const prog = parseFfmpegProgress(line)
    if (prog) {
      const s = this.state
      this.state = {
        ...s,
        status: s.status === 'starting' ? 'live' : s.status,
        fps: prog.fps ?? s.fps,
        bitrateKbps: prog.bitrateKbps ?? s.bitrateKbps,
        speed: prog.speed ?? s.speed
      }
      this.emitState()
      return
    }
    this.pushLog(line)
    if (isFatalError(line) && this.state.status !== 'error' && this.state.status !== 'stopping') {
      this.fail(line)
      this.child?.kill('SIGKILL')
    }
  }

  private pushLog(line: string): void {
    const tail = [...this.state.logTail, line].slice(-LOG_TAIL)
    this.state = { ...this.state, logTail: tail }
    this.emitState()
  }

  private fail(message: string): void {
    const msg = maskSecret(message, this.opts.secret ?? '')
    this.state = { ...this.state, status: 'error', error: msg }
    this.emitState()
  }

  private onExit(code: number | null): void {
    if (this.killTimer) clearTimeout(this.killTimer)
    this.killTimer = null
    this.child = null
    this.queue = []
    this.queuedBytes = 0
    if (this.state.status === 'error') {
      /* giữ lỗi đã ghi nhận */
    } else if (this.state.status === 'stopping' || code === 0) {
      this.state = { ...this.state, status: 'idle', startedAt: undefined, fps: undefined, bitrateKbps: undefined, speed: undefined }
    } else {
      this.fail(`ffmpeg thoát bất ngờ (mã ${code ?? 'không rõ'}).`)
    }
    this.emitState()
    this.finishExit()
  }

  private finishExit(): void {
    this.resolveExit?.()
    this.resolveExit = null
  }

  private emitState(): void {
    this.emit('state', this.getState())
  }
}
