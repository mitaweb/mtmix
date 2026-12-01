import { describe, expect, it } from 'vitest'
import type { PptLiveState } from '../../shared/pptLive'
import { buildGfxCaptureArgs, JpegSplitter, PptCapture, type CaptureProc } from './pptCapture'

const jpeg = (n: number): Buffer => Buffer.from([0xff, 0xd8, 1, 2, n, 0xff, 0x00, 0xff, 0xd9])

describe('buildGfxCaptureArgs', () => {
  it('quay theo hwnd, không con trỏ/viền, xuất MJPEG không độ trễ', () => {
    const a = buildGfxCaptureArgs(986686).join(' ')
    expect(a).toContain('gfxcapture=hwnd=986686:capture_cursor=0:display_border=0:max_framerate=30')
    expect(a).toContain('-fps_mode passthrough')
    expect(a).toContain('-f image2pipe -flush_packets 1 pipe:1')
  })
  it('từ chối hwnd không hợp lệ (không nội suy chuỗi lạ vào lệnh)', () => {
    expect(() => buildGfxCaptureArgs(0)).toThrow()
    expect(() => buildGfxCaptureArgs(Number.NaN)).toThrow()
  })
})

describe('JpegSplitter', () => {
  it('tách nhiều ảnh trong một chunk và ảnh bị cắt giữa các chunk', () => {
    const s = new JpegSplitter()
    const all = Buffer.concat([jpeg(1), jpeg(2), jpeg(3)])
    const got = [...s.push(all.subarray(0, 12)), ...s.push(all.subarray(12, 20)), ...s.push(all.subarray(20))]
    expect(got.map((b) => b[4])).toEqual([1, 2, 3])
    expect(got[0].equals(jpeg(1))).toBe(true)
  })
  it('bỏ rác trước SOI', () => {
    const s = new JpegSplitter()
    expect(s.push(Buffer.concat([Buffer.from([9, 9, 9]), jpeg(7)])).map((b) => b[4])).toEqual([7])
  })
})

class FakeCap implements CaptureProc {
  killed = false
  out: (c: Buffer) => void = () => undefined
  exit: () => void = () => undefined
  onStdout(cb: (c: Buffer) => void): void {
    this.out = cb
  }
  onExit(cb: () => void): void {
    this.exit = cb
  }
  kill(): void {
    this.killed = true
  }
}
const st = (p: Partial<PptLiveState> = {}): PptLiveState => ({ id: 'a', state: 'running', slide: 1, count: 3, clickIndex: 0, clickCount: 0, title: '', hwnd: 5, ...p })
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5))

describe('PptCapture', () => {
  function setup() {
    const procs: FakeCap[] = []
    const args: string[][] = []
    const frames: Array<[string, number]> = []
    const nudges: string[] = []
    const cap = new PptCapture({
      sendFrame: (id, d) => frames.push([id, d.length]),
      getFfmpegPath: () => undefined,
      nudge: (id) => void nudges.push(id),
      idleMs: 10,
      locate: async () => 'ffmpeg',
      retryMs: 1,
      spawn: (_p, a) => {
        const p = new FakeCap()
        procs.push(p)
        args.push(a)
        return p
      }
    })
    return { cap, procs, args, frames, nudges }
  }

  it('bắt đầu quay khi có hwnd, gửi từng khung, chỉ một tiến trình cho cùng hwnd', async () => {
    const { cap, procs, frames } = setup()
    cap.sync(st())
    cap.sync(st({ slide: 2 }))
    await tick()
    expect(procs).toHaveLength(1)
    procs[0].out(Buffer.concat([jpeg(1), jpeg(2)]))
    expect(frames).toEqual([
      ['a', 9],
      ['a', 9]
    ])
  })
  it('hwnd đổi: dừng tiến trình cũ và quay cửa sổ mới', async () => {
    const { cap, procs } = setup()
    cap.sync(st())
    await tick()
    cap.sync(st({ hwnd: 6 }))
    await tick()
    expect(procs[0].killed).toBe(true)
    expect(procs).toHaveLength(2)
  })
  it('hết chiếu (ended) thì dừng quay', async () => {
    const { cap, procs } = setup()
    cap.sync(st())
    await tick()
    cap.sync(st({ state: 'ended', hwnd: 0 }))
    expect(procs[0].killed).toBe(true)
  })
  it('ffmpeg thoát bất ngờ khi đang chiếu: chạy lại', async () => {
    const { cap, procs } = setup()
    cap.sync(st())
    await tick()
    procs[0].exit()
    await tick()
    expect(procs).toHaveLength(2)
  })
  it('stopAll dừng tất cả và không chạy lại', async () => {
    const { cap, procs } = setup()
    cap.sync(st())
    await tick()
    cap.stopAll()
    procs[0].exit()
    await tick()
    expect(procs).toHaveLength(1)
    expect(procs[0].killed).toBe(true)
  })

  it('im lặng sau một đợt khung thì nudge một lần; khung giải phóng sau nudge không gây nudge tiếp', async () => {
    const { cap, procs, nudges } = setup()
    cap.sync(st())
    await tick()
    procs[0].out(jpeg(1))
    await new Promise((r) => setTimeout(r, 30))
    expect(nudges).toEqual(['a'])
    procs[0].out(jpeg(2)) // khung được giải phóng bởi nudge
    await new Promise((r) => setTimeout(r, 30))
    expect(nudges).toEqual(['a'])
    procs[0].out(jpeg(3)) // thay đổi thật kế tiếp lại được nudge
    await new Promise((r) => setTimeout(r, 30))
    expect(nudges).toEqual(['a', 'a'])
  })
})
