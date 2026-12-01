import { spawn as nodeSpawn } from 'node:child_process'
import { REMOTE_IPC, type StartResult, type StreamChunkMsg, type StreamInput, type StreamStatus } from '../../shared/remoteInputs'
import { locateFfmpeg } from '../ffmpeg/locate'
import { nextAttempt, reconnectDelayMs } from './reconnect'
import { buildStreamDecodeArgs, maskStreamText, validateStreamInput } from './streamArgs'

/** Phần tối thiểu của ChildProcess (để fake trong test). */
export interface StreamChild {
  stdout: { on(event: 'data', cb: (chunk: Uint8Array) => void): unknown } | null
  stderr: { on(event: 'data', cb: (chunk: Uint8Array | string) => void): unknown } | null
  on(event: 'exit', cb: (code: number | null) => void): unknown
  on(event: 'error', cb: (err: Error) => void): unknown
  kill(signal?: string): boolean
}

export interface StreamHostDeps {
  /** Gửi tới renderer (webContents.send). */
  send(channel: string, payload: StreamChunkMsg | StreamStatus): void
  /** Đường dẫn ffmpeg người dùng đặt (rỗng = PATH). */
  getFfmpegPath(): string | undefined
  spawn?: (cmd: string, args: string[]) => StreamChild
  locate?: (userPath?: string) => Promise<string>
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (t: unknown) => void
}

const LOG_TAIL = 30
const LOG_THROTTLE_MS = 400
const NOISE = /Missing reference picture|Last message repeated|non-existing PPS|co located POCs|decode_slice_header|error while decoding MB|concealing/i

const defaultSpawn = (cmd: string, args: string[]): StreamChild =>
  nodeSpawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }) as unknown as StreamChild

interface Session {
  config: StreamInput
  ffmpegPath: string
  generation: number
  attempt: number
  child: StreamChild | null
  exited: Promise<void>
  resolveExit: (() => void) | null
  stopped: boolean
  gotData: boolean
  liveSince: number
  timer: unknown
  logTail: string[]
  stderrBuf: string
  status: StreamStatus
  lastEmit: number
  logTimer: unknown
}

/**
 * Mỗi input "Luồng mạng" = một tiến trình ffmpeg giải mã/mã hoá lại thành fragmented MP4 trên stdout.
 * Tự kết nối lại với backoff; renderer nhận dữ liệu qua IPC (REMOTE_IPC.streamData).
 */
export class StreamHost {
  private readonly sessions = new Map<string, Session>()
  /** Phiên đang đóng: start() cùng id phải chờ để cổng chờ được giải phóng. */
  private readonly closing = new Map<string, Promise<void>>()
  private readonly spawnFn: NonNullable<StreamHostDeps['spawn']>
  private readonly locate: NonNullable<StreamHostDeps['locate']>
  private readonly now: () => number
  private readonly setTimer: NonNullable<StreamHostDeps['setTimer']>
  private readonly clearTimer: NonNullable<StreamHostDeps['clearTimer']>

  constructor(private readonly deps: StreamHostDeps) {
    this.spawnFn = deps.spawn ?? defaultSpawn
    this.locate = deps.locate ?? locateFfmpeg
    this.now = deps.now ?? Date.now
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>))
  }

  getStatus(id: string): StreamStatus | null {
    return this.sessions.get(id)?.status ?? null
  }

  async start(config: StreamInput): Promise<StartResult> {
    const v = validateStreamInput(config)
    if (!v.ok) return { ok: false, error: v.error }
    await this.stop(config.id)
    await this.closing.get(config.id)
    let ffmpegPath: string
    try {
      ffmpegPath = await this.locate(this.deps.getFfmpegPath()?.trim() || undefined)
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
    let resolveExit: (() => void) | null = null
    const s: Session = {
      config,
      ffmpegPath,
      generation: 0,
      attempt: 0,
      child: null,
      exited: Promise.resolve(),
      resolveExit,
      stopped: false,
      gotData: false,
      liveSince: 0,
      timer: null,
      logTail: [],
      stderrBuf: '',
      status: { id: config.id, status: 'connecting', attempt: 0, logTail: [], generation: 0 },
      lastEmit: 0,
      logTimer: null
    }
    this.sessions.set(config.id, s)
    this.launch(s)
    return { ok: true }
  }

  async stop(id: string): Promise<void> {
    const s = this.sessions.get(id)
    if (!s) return this.closing.get(id)
    s.stopped = true
    if (s.timer) this.clearTimer(s.timer)
    if (s.logTimer) this.clearTimer(s.logTimer)
    s.timer = s.logTimer = null
    this.sessions.delete(id)
    const child = s.child
    if (child) {
      const closed = (async (): Promise<void> => {
        child.kill()
        await s.exited
      })()
      this.closing.set(id, closed)
      await closed
      if (this.closing.get(id) === closed) this.closing.delete(id)
    }
    this.deps.send(REMOTE_IPC.streamStatus, { ...s.status, status: 'idle', attempt: 0, retryInMs: undefined, error: undefined, logTail: [...s.logTail] })
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.stop(id)))
  }

  // ------------------------------------------------------------------ nội bộ
  private launch(s: Session): void {
    s.generation += 1
    s.gotData = false
    s.stderrBuf = ''
    s.exited = new Promise<void>((r) => (s.resolveExit = r))
    this.setStatus(s, { status: s.attempt > 0 ? 'reconnecting' : 'connecting', retryInMs: undefined })
    let child: StreamChild
    try {
      child = this.spawnFn(s.ffmpegPath, buildStreamDecodeArgs(s.config))
    } catch (e) {
      this.pushLog(s, `Không chạy được ffmpeg: ${(e as Error).message}`)
      this.onExit(s, 1)
      return
    }
    s.child = child
    child.stdout?.on('data', (chunk) => {
      if (s.stopped) return
      if (!s.gotData) {
        s.gotData = true
        s.liveSince = this.now()
        this.setStatus(s, { status: 'live', attempt: 0, error: undefined, retryInMs: undefined })
      }
      this.deps.send(REMOTE_IPC.streamData, { id: s.config.id, generation: s.generation, data: chunk })
    })
    child.stderr?.on('data', (d) => this.onStderr(s, typeof d === 'string' ? d : Buffer.from(d).toString('utf8')))
    child.on('error', (err) => {
      this.pushLog(s, `Không chạy được ffmpeg: ${err.message}`)
      s.child = null
      this.onExit(s, 1)
    })
    child.on('exit', (code) => {
      s.child = null
      this.onExit(s, code)
    })
  }

  private onExit(s: Session, code: number | null): void {
    const resolve = s.resolveExit
    s.resolveExit = null
    resolve?.()
    if (s.logTimer) this.clearTimer(s.logTimer)
    s.logTimer = null
    if (s.stopped) return
    const ranMs = s.gotData ? this.now() - s.liveSince : 0
    s.attempt = nextAttempt(s.attempt, ranMs)
    const last = [...s.logTail].reverse().find((l) => !NOISE.test(l))
    const reason = last ?? (code === 0 ? 'Nguồn đã ngắt kết nối.' : `ffmpeg thoát (mã ${code ?? 'không rõ'}).`)
    if (!s.config.reconnect) {
      this.setStatus(s, { status: 'error', error: reason, retryInMs: undefined })
      return
    }
    const delay = reconnectDelayMs(Math.max(0, s.attempt - 1))
    this.setStatus(s, { status: 'reconnecting', attempt: Math.max(1, s.attempt), retryInMs: delay, error: reason })
    s.timer = this.setTimer(() => {
      s.timer = null
      if (!s.stopped) this.launch(s)
    }, delay)
  }

  private onStderr(s: Session, text: string): void {
    s.stderrBuf += text
    const parts = s.stderrBuf.split(/[\r\n]+/)
    s.stderrBuf = parts.pop() ?? ''
    let added = false
    for (const raw of parts) {
      const line = raw.trim()
      if (!line || NOISE.test(line)) continue
      this.pushLog(s, line, false)
      added = true
    }
    if (added) this.emitThrottled(s)
  }

  private pushLog(s: Session, raw: string, emit = true): void {
    s.logTail = [...s.logTail, maskStreamText(raw, s.config)].slice(-LOG_TAIL)
    if (emit) this.setStatus(s, {})
  }

  private emitThrottled(s: Session): void {
    const t = this.now()
    if (t - s.lastEmit >= LOG_THROTTLE_MS) return this.setStatus(s, {})
    if (s.logTimer) return
    s.logTimer = this.setTimer(() => {
      s.logTimer = null
      if (!s.stopped) this.setStatus(s, {})
    }, LOG_THROTTLE_MS)
  }

  private setStatus(s: Session, patch: Partial<StreamStatus>): void {
    s.status = { ...s.status, ...patch, generation: s.generation, logTail: [...s.logTail] }
    s.lastEmit = this.now()
    this.deps.send(REMOTE_IPC.streamStatus, s.status)
  }
}
