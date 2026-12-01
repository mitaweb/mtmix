import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { defaultStreamInput, REMOTE_IPC, type StreamChunkMsg, type StreamInput, type StreamStatus } from '../../shared/remoteInputs'
import { StreamHost, type StreamChild } from './streamHost'

class FakeChild extends EventEmitter {
  stdout = new EventEmitter() as unknown as StreamChild['stdout']
  stderr = new EventEmitter() as unknown as StreamChild['stderr']
  killed = false
  kill(): boolean {
    this.killed = true
    queueMicrotask(() => this.emit('exit', null))
    return true
  }
  out(b: number[]): void {
    ;(this.stdout as unknown as EventEmitter).emit('data', new Uint8Array(b))
  }
  err(t: string): void {
    ;(this.stderr as unknown as EventEmitter).emit('data', t)
  }
  die(code: number): void {
    this.emit('exit', code)
  }
}

function setup(cfg: Partial<StreamInput> = {}) {
  const children: FakeChild[] = []
  const timers: Array<{ fn: () => void; ms: number; cancelled?: boolean }> = []
  const sent: Array<{ channel: string; payload: StreamChunkMsg | StreamStatus }> = []
  let t = 0
  const host = new StreamHost({
    send: (channel, payload) => sent.push({ channel, payload }),
    getFfmpegPath: () => undefined,
    locate: async () => 'ffmpeg',
    spawn: () => {
      const c = new FakeChild()
      children.push(c)
      return c as unknown as StreamChild
    },
    now: () => t,
    setTimer: (fn, ms) => (timers.push({ fn, ms }), timers.length),
    clearTimer: (id) => {
      timers[(id as number) - 1].cancelled = true
    }
  })
  const config: StreamInput = { ...defaultStreamInput('s1'), protocol: 'srt', mode: 'pull', url: 'srt://127.0.0.1:9000', ...cfg }
  const statuses = (): string[] => sent.filter((m) => m.channel === REMOTE_IPC.streamStatus).map((m) => (m.payload as StreamStatus).status)
  const active = (): typeof timers => timers.filter((x) => !x.cancelled)
  return { host, children, timers, active, sent, config, statuses, advance: (ms: number) => (t += ms) }
}

describe('StreamHost', () => {
  it('connecting → live khi có dữ liệu đầu tiên, chuyển tiếp từng chunk kèm generation', async () => {
    const s = setup()
    expect(await s.host.start(s.config)).toEqual({ ok: true })
    expect(s.statuses()).toEqual(['connecting'])
    s.children[0].out([1, 2, 3])
    expect(s.statuses()).toContain('live')
    const chunk = s.sent.find((m) => m.channel === REMOTE_IPC.streamData)?.payload as StreamChunkMsg
    expect(chunk).toMatchObject({ id: 's1', generation: 1 })
    expect(Array.from(chunk.data)).toEqual([1, 2, 3])
  })
  it('mất kết nối → reconnecting theo backoff, thử lại tăng generation', async () => {
    const s = setup()
    await s.host.start(s.config)
    s.children[0].die(1)
    s.children[0].err('') // no-op
    expect(s.statuses().at(-1)).toBe('reconnecting')
    expect(s.timers[0].ms).toBe(500)
    s.timers[0].fn()
    expect(s.children).toHaveLength(2)
    s.children[1].die(1)
    expect(s.timers[1].ms).toBe(1000)
    s.timers[1].fn()
    s.children[2].out([9])
    const lastData = s.sent.filter((m) => m.channel === REMOTE_IPC.streamData).at(-1)?.payload as StreamChunkMsg
    expect(lastData.generation).toBe(3)
  })
  it('chạy ổn định lâu rồi rớt thì backoff reset', async () => {
    const s = setup()
    await s.host.start(s.config)
    s.children[0].die(1)
    s.timers[0].fn()
    s.children[1].out([1])
    s.advance(20_000)
    s.children[1].die(0)
    expect(s.timers[1].ms).toBe(500)
  })
  it('reconnect tắt → error kèm dòng log cuối, không hẹn giờ', async () => {
    const s = setup({ reconnect: false })
    await s.host.start(s.config)
    s.children[0].err('Connection refused\n')
    s.children[0].die(1)
    const last = s.sent.filter((m) => m.channel === REMOTE_IPC.streamStatus).at(-1)?.payload as StreamStatus
    expect(last.status).toBe('error')
    expect(last.error).toMatch(/refused/)
    expect(s.active()).toHaveLength(0)
  })
  it('che khoá luồng/mật khẩu trong log gửi renderer', async () => {
    const s = setup({ protocol: 'rtmp', mode: 'listen', streamKey: 'topsecret' })
    await s.host.start(s.config)
    s.children[0].err('Opening rtmp://0.0.0.0:1935/live/topsecret for reading\n')
    s.children[0].die(1)
    const all = JSON.stringify(s.sent.filter((m) => m.channel === REMOTE_IPC.streamStatus).map((m) => m.payload))
    expect(all).not.toContain('topsecret')
    expect(all).toContain('***')
  })
  it('stop kill tiến trình, báo idle và không reconnect', async () => {
    const s = setup()
    await s.host.start(s.config)
    await s.host.stop('s1')
    expect(s.children[0].killed).toBe(true)
    expect(s.statuses().at(-1)).toBe('idle')
    expect(s.active()).toHaveLength(0)
  })
  it('cấu hình sai thì không spawn', async () => {
    const s = setup({ url: '' })
    const r = await s.host.start(s.config)
    expect(r.ok).toBe(false)
    expect(s.children).toHaveLength(0)
  })
  it('start lại cùng id kill phiên cũ trước', async () => {
    const s = setup()
    await s.host.start(s.config)
    await s.host.start(s.config)
    expect(s.children[0].killed).toBe(true)
    expect(s.children).toHaveLength(2)
  })
})
