import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { encodeCommand, liveErrorMessage, parseLiveLine, type PptLiveCommand, type PptLiveState } from '../../shared/pptLive'
import { PptNavGate } from '../../shared/pptNavGate'
import type { StartResult } from '../../shared/remoteInputs'
import { PPT_EXTENSIONS } from './pptExport'
import { buildLiveScript } from './pptLiveScript'

/** Tiến trình PowerShell (tách ra để test bằng bản giả). */
export interface LiveProc {
  write(line: string): void
  onStdout(cb: (chunk: string) => void): void
  onStderr(cb: (chunk: string) => void): void
  onExit(cb: (code: number | null) => void): void
  kill(): void
}
export type SpawnLive = (scriptPath: string, path: string) => LiveProc

export const defaultSpawnLive: SpawnLive = (scriptPath, path) => {
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Path', path],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
  )
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  // EPIPE khi script đã thoát: bỏ qua.
  child.stdin.on('error', () => undefined)
  return {
    write: (l) => void child.stdin.write(l),
    onStdout: (cb) => void child.stdout.on('data', cb),
    onStderr: (cb) => void child.stderr.on('data', cb),
    onExit: (cb) => void child.on('exit', (code) => cb(code)),
    kill: () => void child.kill()
  }
}

/** Ghi script ra đĩa (BOM để Windows PowerShell 5.1 đọc UTF-8). */
export function writeLiveScript(scriptPath: string): void {
  mkdirSync(dirname(scriptPath), { recursive: true })
  writeFileSync(scriptPath, '﻿' + buildLiveScript(), 'utf8')
}

/** Cắt dòng từ các mảnh stdout (một dòng có thể bị chia giữa hai chunk). */
export class LineBuffer {
  private rest = ''
  push(chunk: string): string[] {
    const parts = (this.rest + chunk).split(/\r?\n/)
    this.rest = parts.pop() ?? ''
    return parts
  }
}

interface Session {
  id: string
  path: string
  proc: LiveProc
  state: PptLiveState
  stopping: boolean
  exited: boolean
  lines: LineBuffer
  startWaiters: Array<(r: StartResult) => void>
  exitWaiters: Array<() => void>
  stderrTail: string
  titles: string[]
  /** Chỉ một lệnh điều hướng ở trong script; bước dồn bị giới hạn (xem shared/pptNavGate.ts). */
  gate: PptNavGate
}

export interface PptLiveDeps {
  send: (state: PptLiveState) => void
  scriptPath: string
  spawn?: SpawnLive
  /** Chờ tối đa bao lâu cho lần mở PowerPoint + bắt đầu chiếu (ms). */
  startTimeoutMs?: number
  stopTimeoutMs?: number
}

const FATAL = new Set(['no-ppt', 'not-found', 'protected', 'open-failed'])

/** Quản lý các phiên PowerPoint trực tiếp (mỗi input một tiến trình PowerShell). */
export class PptLiveHost {
  private readonly sessions = new Map<string, Session>()
  private scriptWritten = false
  private readonly doSpawn: SpawnLive

  constructor(private readonly deps: PptLiveDeps) {
    this.doSpawn = deps.spawn ?? defaultSpawnLive
  }

  getState(id: string): PptLiveState | undefined {
    return this.sessions.get(id)?.state
  }

  async start(id: string, path: string, slide = 1): Promise<StartResult> {
    if (process.platform !== 'win32' && !this.deps.spawn) {
      return { ok: false, error: 'Trình chiếu PowerPoint trực tiếp chỉ hỗ trợ trên Windows có cài Microsoft PowerPoint.' }
    }
    const ext = path.slice(path.lastIndexOf('.')).toLowerCase()
    if (!PPT_EXTENSIONS.includes(ext)) return { ok: false, error: liveErrorMessage('not-found', '') }

    let s = this.sessions.get(id)
    if (s && s.path !== path) {
      await this.stop(id)
      s = undefined
    }
    if (!s) {
      if (!this.scriptWritten && !this.deps.spawn) {
        writeLiveScript(this.deps.scriptPath)
        this.scriptWritten = true
      }
      s = this.create(id, path)
    }
    const session = s
    const done = new Promise<StartResult>((resolve) => {
      const timer = setTimeout(() => {
        session.startWaiters = session.startWaiters.filter((w) => w !== wrapped)
        resolve({ ok: false, error: 'PowerPoint không phản hồi (quá thời gian chờ).' })
      }, this.deps.startTimeoutMs ?? 120_000)
      const wrapped = (r: StartResult): void => {
        clearTimeout(timer)
        resolve(r)
      }
      session.startWaiters.push(wrapped)
    })
    const line = encodeCommand({ cmd: 'start', slide })
    if (line) session.proc.write(line)
    return done
  }

  command(id: string, cmd: PptLiveCommand): void {
    const s = this.sessions.get(id)
    if (!s || s.stopping || !encodeCommand(cmd)) return
    this.writeAll(s, s.gate.submit(cmd, Date.now()))
  }

  private writeAll(s: Session, cmds: PptLiveCommand[]): void {
    for (const c of cmds) {
      const line = encodeCommand(c)
      if (line) s.proc.write(line)
    }
  }

  /** Thoát êm (đóng tệp, thoát PowerPoint nếu ta đã mở nó); quá hạn thì diệt đúng tiến trình PowerShell của ta. */
  stop(id: string): Promise<void> {
    const s = this.sessions.get(id)
    if (!s) return Promise.resolve()
    if (s.exited) return Promise.resolve()
    s.stopping = true
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        s.proc.kill()
      }, this.deps.stopTimeoutMs ?? 10_000)
      s.exitWaiters.push(() => {
        clearTimeout(timer)
        resolve()
      })
      const line = encodeCommand({ cmd: 'quit' })
      if (line) s.proc.write(line)
    })
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.stop(id)))
  }

  private emit(s: Session, patch: Partial<PptLiveState>): void {
    s.state = { ...s.state, ...patch }
    this.deps.send(s.state)
  }

  private create(id: string, path: string): Session {
    const proc = this.doSpawn(this.deps.scriptPath, path)
    const s: Session = {
      id,
      path,
      proc,
      state: { id, state: 'opening', slide: 0, count: 0, clickIndex: 0, clickCount: 0, title: '', hwnd: 0 },
      stopping: false,
      exited: false,
      lines: new LineBuffer(),
      startWaiters: [],
      exitWaiters: [],
      stderrTail: '',
      titles: [],
      gate: new PptNavGate()
    }
    this.sessions.set(id, s)
    this.deps.send(s.state)
    proc.onStdout((chunk) => {
      for (const line of s.lines.push(chunk)) this.onLine(s, line)
    })
    proc.onStderr((chunk) => {
      s.stderrTail = (s.stderrTail + chunk).slice(-600)
    })
    proc.onExit(() => {
      s.exited = true
      if (this.sessions.get(id) === s) this.sessions.delete(id)
      if (!s.stopping && s.state.state !== 'error') {
        const msg = s.stderrTail.trim() ? liveErrorMessage('', s.stderrTail) : 'PowerPoint đã dừng đột ngột.'
        this.emit(s, { state: 'error', error: msg, hwnd: 0 })
        this.resolveStart(s, { ok: false, error: msg })
      } else if (s.stopping) {
        this.emit(s, { state: 'ended', hwnd: 0, slide: 0, clickIndex: 0, clickCount: 0 })
      }
      this.resolveStart(s, { ok: false, error: 'PowerPoint đã đóng.' })
      for (const w of s.exitWaiters.splice(0)) w()
    })
    return s
  }

  private resolveStart(s: Session, r: StartResult): void {
    for (const w of s.startWaiters.splice(0)) w(r)
  }

  private onLine(s: Session, line: string): void {
    const m = parseLiveLine(line, s.id)
    if (!m) return
    if (m.kind === 'ack') {
      this.writeAll(s, s.gate.ack(Date.now()))
      return
    }
    if (m.kind === 'error') {
      const msg = liveErrorMessage(m.code, m.message)
      this.emit(s, { state: FATAL.has(m.code) ? 'error' : s.state.state, error: msg })
      this.resolveStart(s, { ok: false, error: msg })
      return
    }
    if (m.kind === 'outline') {
      s.titles = m.titles
      this.emit(s, { titles: m.titles })
      return
    }
    s.state = { ...m.state, ...(s.titles.length ? { titles: s.titles } : {}) }
    this.deps.send(s.state)
    if (m.state.state === 'running' || m.state.state === 'paused' || m.state.state === 'black' || m.state.state === 'white') {
      this.resolveStart(s, { ok: true })
    }
  }
}
