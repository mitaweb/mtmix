import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FfmpegSession } from './session'
import type { ChildLike, FfmpegSessionOptions } from './session'
import type { OutputState } from '../../shared/output'

class FakeStdin extends EventEmitter {
  chunks: Uint8Array[] = []
  ended = false
  destroyed = false
  blocked = false
  write(c: Uint8Array) {
    this.chunks.push(c)
    return !this.blocked
  }
  end() {
    this.ended = true
  }
}
class FakeChild extends EventEmitter {
  stdin = new FakeStdin()
  stderr = new EventEmitter()
  killed: string | undefined
  kill(sig?: string) {
    this.killed = sig ?? 'SIGTERM'
    return true
  }
}
const make = (opts: Partial<FfmpegSessionOptions> = {}) => {
  const child = new FakeChild()
  const session = new FfmpegSession({ ffmpegPath: 'ffmpeg', spawn: () => child as unknown as ChildLike, ...opts })
  const states: OutputState[] = []
  session.on('state', (s: OutputState) => states.push(s))
  return { child, session, states }
}
const bytes = (n: number) => new Uint8Array(n)

describe('FfmpegSession', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('goes starting -> live on first stats line and reports progress', () => {
    const { child, session } = make()
    session.start(['-i', 'pipe:0'])
    expect(session.getState().status).toBe('starting')
    child.stderr.emit('data', Buffer.from('frame=  10 fps= 30 q=1 size=1kB time=00:00:01.00 bitrate= 500.0kbits/s speed=1x\r'))
    const s = session.getState()
    expect(s.status).toBe('live')
    expect(s.fps).toBe(30)
    expect(s.bitrateKbps).toBe(500)
  })

  it('masks the secret in log lines and keeps only the last 30', () => {
    const { child, session } = make({ secret: 'SECRETKEY' })
    session.start([])
    child.stderr.emit('data', 'Output #0, flv, to rtmp://h/app/SECRETKEY\n')
    for (let i = 0; i < 40; i++) child.stderr.emit('data', `line ${i}\n`)
    const tail = session.getState().logTail
    expect(tail).toHaveLength(30)
    expect(tail.join('\n')).not.toContain('SECRETKEY')
    expect(tail[29]).toBe('line 39')
  })

  it('masks the secret in the first log line too', () => {
    const { child, session } = make({ secret: 'SECRETKEY' })
    session.start([])
    child.stderr.emit('data', 'Output #0, flv, to rtmp://h/app/SECRETKEY\n')
    expect(session.getState().logTail[0]).toBe('Output #0, flv, to rtmp://h/app/***')
  })

  it('queues chunks while stdin is blocked and flushes in order on drain', () => {
    const { child, session } = make()
    session.start([])
    child.stdin.blocked = true
    const a = bytes(1)
    const b = bytes(2)
    const c = bytes(3)
    session.write(a)
    session.write(b)
    session.write(c)
    expect(child.stdin.chunks).toEqual([a])
    child.stdin.blocked = false
    child.stdin.emit('drain')
    expect(child.stdin.chunks).toEqual([a, b, c])
  })

  it('errors and kills when the queue exceeds its cap', () => {
    const { child, session } = make({ maxQueueBytes: 10 })
    session.start([])
    child.stdin.blocked = true
    session.write(bytes(5))
    session.write(bytes(8))
    session.write(bytes(8))
    expect(session.getState().status).toBe('error')
    expect(session.getState().error).toMatch(/quá chậm/)
    expect(child.killed).toBe('SIGKILL')
  })

  it('stop() ends stdin, waits for exit, returns to idle', async () => {
    const { child, session } = make()
    session.start([])
    const p = session.stop()
    expect(child.stdin.ended).toBe(true)
    expect(session.getState().status).toBe('stopping')
    child.emit('exit', 0, null)
    await p
    expect(session.getState().status).toBe('idle')
    expect(child.killed).toBeUndefined()
  })

  it('stop() flushes queued data before ending stdin', async () => {
    const { child, session } = make()
    session.start([])
    child.stdin.blocked = true
    session.write(bytes(1))
    session.write(bytes(2))
    const p = session.stop()
    expect(child.stdin.ended).toBe(false)
    child.stdin.blocked = false
    child.stdin.emit('drain')
    expect(child.stdin.chunks).toHaveLength(2)
    expect(child.stdin.ended).toBe(true)
    child.emit('exit', 0, null)
    await p
  })

  it('stop() kills ffmpeg if it does not exit in time', async () => {
    const { child, session } = make({ stopTimeoutMs: 1000 })
    session.start([])
    const p = session.stop()
    await vi.advanceTimersByTimeAsync(1000)
    expect(child.killed).toBe('SIGKILL')
    child.emit('exit', null, 'SIGKILL')
    await p
    expect(session.getState().status).toBe('idle')
  })

  it('a fatal stderr line sets error and kills', () => {
    const { child, session } = make()
    session.start([])
    child.stderr.emit('data', 'rtmp://h/app: Connection refused\n')
    expect(session.getState().status).toBe('error')
    expect(session.getState().error).toContain('Connection refused')
    expect(child.killed).toBe('SIGKILL')
    child.emit('exit', 1, null)
    expect(session.getState().status).toBe('error')
  })

  it('unexpected non-zero exit is an error', () => {
    const { child, session } = make()
    session.start([])
    child.emit('exit', 1, null)
    expect(session.getState().status).toBe('error')
  })

  it('spawn error (ENOENT) is reported', () => {
    const { child, session } = make()
    session.start([])
    child.emit('error', new Error('spawn ENOENT'))
    expect(session.getState().status).toBe('error')
    expect(session.getState().error).toContain('ENOENT')
  })

  it('ignores writes after stop was requested', async () => {
    const { child, session } = make()
    session.start([])
    const p = session.stop()
    session.write(bytes(1))
    expect(child.stdin.chunks).toHaveLength(0)
    child.emit('exit', 0, null)
    await p
  })
})
