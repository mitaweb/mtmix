import { describe, expect, it } from 'vitest'
import type { PptLiveState } from '../../shared/pptLive'
import { buildLiveScript } from './pptLiveScript'
import { LineBuffer, PptLiveHost, type LiveProc } from './pptLive'

class FakeProc implements LiveProc {
  written: string[] = []
  killed = false
  out: (c: string) => void = () => undefined
  err: (c: string) => void = () => undefined
  exit: (c: number | null) => void = () => undefined
  write(l: string): void {
    this.written.push(l)
    if (l.includes('"quit"')) setTimeout(() => this.exit(0), 0)
  }
  onStdout(cb: (c: string) => void): void {
    this.out = cb
  }
  onStderr(cb: (c: string) => void): void {
    this.err = cb
  }
  onExit(cb: (c: number | null) => void): void {
    this.exit = cb
  }
  kill(): void {
    this.killed = true
    this.exit(1)
  }
}

const stateLine = (o: object): string =>
  JSON.stringify({ event: 'state', state: 'running', slide: 1, count: 3, clickIndex: 0, clickCount: 0, title: 'T', hwnd: 77, ...o }) + '\n'

function setup(opts: { startTimeoutMs?: number; stopTimeoutMs?: number } = {}) {
  const proc = new FakeProc()
  const events: PptLiveState[] = []
  const spawned: string[][] = []
  const host = new PptLiveHost({
    send: (s) => events.push(s),
    scriptPath: 'x.ps1',
    spawn: (script, path) => {
      spawned.push([script, path])
      return proc
    },
    ...opts
  })
  return { host, proc, events, spawned }
}

describe('LineBuffer', () => {
  it('ghép dòng bị chia giữa hai chunk và bỏ CR', () => {
    const b = new LineBuffer()
    expect(b.push('{"a":')).toEqual([])
    expect(b.push('1}\r\n{"b":2}\n{"c"')).toEqual(['{"a":1}', '{"b":2}'])
    expect(b.push(':3}\n')).toEqual(['{"c":3}'])
  })
})

describe('PptLiveHost', () => {
  it('start: truyền đường dẫn qua tham số, gửi lệnh start, resolve khi đã chiếu', async () => {
    const { host, proc, spawned, events } = setup()
    const p = host.start('a', 'C:\\x y\\a.pptx', 1)
    expect(spawned).toEqual([['x.ps1', 'C:\\x y\\a.pptx']])
    expect(proc.written[0]).toBe('{"cmd":"start","slide":1}\n')
    proc.out(stateLine({ state: 'opening', slide: 0 }).slice(0, 20))
    proc.out(stateLine({ state: 'opening', slide: 0 }).slice(20) + stateLine({ state: 'idle', slide: 0 }))
    proc.out(stateLine({}))
    await expect(p).resolves.toEqual({ ok: true })
    expect(events.at(-1)).toMatchObject({ id: 'a', state: 'running', slide: 1, count: 3, hwnd: 77 })
    expect(host.getState('a')?.state).toBe('running')
  })

  it('lỗi nghiêm trọng: trả lỗi tiếng Việt và phát trạng thái error', async () => {
    const { host, proc, events } = setup()
    const p = host.start('a', 'C:\\a.pptx')
    proc.out('{"event":"error","code":"no-ppt","message":"80040154"}\n')
    const r = await p
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/chưa cài Microsoft PowerPoint/)
    expect(events.at(-1)?.state).toBe('error')
    proc.exit(1)
  })

  it('lệnh được mã hoá và gửi; lệnh lạ bị bỏ', () => {
    const { host, proc } = setup()
    void host.start('a', 'C:\\a.pptx')
    host.command('a', { cmd: 'next' })
    proc.out('{"event":"ack"}\n')
    host.command('a', { cmd: 'goto', n: 5 })
    host.command('a', { cmd: 'evil' } as never)
    host.command('zzz', { cmd: 'next' })
    expect(proc.written.slice(1)).toEqual(['{"cmd":"next"}\n', '{"cmd":"goto","n":5}\n'])
  })

  it('bấm dồn khi PowerPoint bận: chỉ một lệnh điều hướng trong script, tối đa 1 bước chờ, ack mới phát tiếp', () => {
    const { host, proc } = setup()
    void host.start('a', 'C:\a.pptx')
    for (let i = 0; i < 12; i++) host.command('a', { cmd: 'next' })
    expect(proc.written.slice(1)).toEqual(['{"cmd":"next"}\n'])
    proc.out('{"event":"ack"}\n')
    expect(proc.written.slice(1)).toEqual(['{"cmd":"next"}\n', '{"cmd":"next"}\n'])
    proc.out('{"event":"ack"}\n')
    proc.out('{"event":"ack"}\n')
    expect(proc.written.slice(1)).toHaveLength(2)
  })

  it('màn đen không bị chặn sau hàng chờ điều hướng', () => {
    const { host, proc } = setup()
    void host.start('a', 'C:\a.pptx')
    host.command('a', { cmd: 'next' })
    host.command('a', { cmd: 'next' })
    host.command('a', { cmd: 'black' })
    expect(proc.written.slice(1)).toEqual(['{"cmd":"next"}\n', '{"cmd":"black"}\n'])
  })

  it('người dùng đóng cửa sổ chiếu: trạng thái ended được chuyển tiếp', async () => {
    const { host, proc, events } = setup()
    const p = host.start('a', 'C:\\a.pptx')
    proc.out(stateLine({}))
    await p
    proc.out(stateLine({ state: 'ended', slide: 0, hwnd: 0 }))
    expect(events.at(-1)).toMatchObject({ state: 'ended', hwnd: 0 })
  })

  it('stop: gửi quit và chờ thoát; không diệt tiến trình khi nó thoát êm', async () => {
    const { host, proc } = setup()
    void host.start('a', 'C:\\a.pptx')
    await host.stop('a')
    expect(proc.written.at(-1)).toBe('{"cmd":"quit"}\n')
    expect(proc.killed).toBe(false)
    expect(host.getState('a')).toBeUndefined()
  })

  it('stop: quá hạn thì diệt đúng tiến trình của mình', async () => {
    const { host, proc } = setup({ stopTimeoutMs: 20 })
    proc.write = (l: string) => void proc.written.push(l) // không tự thoát khi nhận quit
    void host.start('a', 'C:\\a.pptx')
    await host.stop('a')
    expect(proc.killed).toBe(true)
  })

  it('tiến trình chết bất ngờ: báo lỗi và dọn phiên', async () => {
    const { host, proc, events } = setup()
    const p = host.start('a', 'C:\\a.pptx')
    proc.exit(1)
    const r = await p
    expect(r.ok).toBe(false)
    expect(events.at(-1)?.state).toBe('error')
    expect(host.getState('a')).toBeUndefined()
  })

  it('đổi tệp: dừng phiên cũ rồi tạo phiên mới', async () => {
    const proc1 = new FakeProc()
    const proc2 = new FakeProc()
    const procs = [proc1, proc2]
    const spawned: string[] = []
    const host = new PptLiveHost({ send: () => undefined, scriptPath: 'x', spawn: (_s, p) => (spawned.push(p), procs.shift()!) })
    void host.start('a', 'C:\\one.pptx')
    void host.start('a', 'C:\\two.pptx')
    await new Promise((r) => setTimeout(r, 20))
    expect(proc1.written.some((l) => l.includes('quit'))).toBe(true)
    expect(spawned).toEqual(['C:\\one.pptx', 'C:\\two.pptx'])
  })

  it('từ chối phần mở rộng lạ', async () => {
    const { host, spawned } = setup()
    const r = await host.start('a', 'C:\\a.exe')
    expect(r.ok).toBe(false)
    expect(spawned).toEqual([])
  })
})

describe('buildLiveScript', () => {
  const s = buildLiveScript()
  it('nhận đường dẫn qua tham số và điều khiển COM đúng cách', () => {
    expect(s).toContain('[string]$Path')
    expect(s).toContain('ShowType = 1')
    expect(s).toContain('$v.Next()')
    expect(s).toContain("event = 'ack'")
    expect(s).toContain('GetClickIndex')
    expect(s).toContain('PPTFrameClass')
  })
  it('chỉ ASCII và không có cú pháp làm hỏng template string', () => {
    expect(/[^\x00-\x7f]/.test(s)).toBe(false)
    expect(s).not.toContain('${')
    expect(s).not.toContain('Invoke-Command')
  })
})
