import { describe, expect, it } from 'vitest'
import { createInitialState, makeInput, productionReducer as reduce } from './production'
import { parseProject, serializeProject } from './project'

const extras = { stream: { url: 'rtmp://x/live', bitrateKbps: 3000 } }

describe('project file', () => {
  it('round-trips inputs, overlays and transition settings', () => {
    let s = createInitialState()
    s = reduce(s, { type: 'addInput', input: makeInput('title', 't1', { title: 'Xin chào' }) })
    s = reduce(s, { type: 'addInput', input: makeInput('video', 'v1', { path: 'C:\\clips\\a.mp4' }) })
    s = reduce(s, { type: 'toggleOverlayInput', channel: 2, inputId: 't1' })
    s = reduce(s, { type: 'setDuration', ms: 750 })
    const out = parseProject(serializeProject(s, extras))
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.project.inputs).toEqual(s.inputs)
    expect(out.project.overlays[2].inputId).toBe('t1')
    expect(out.project.durationMs).toBe(750)
    expect(out.project.stream).toEqual(extras.stream)
  })

  it('never writes a stream key', () => {
    const json = serializeProject(createInitialState(), { stream: { url: 'u', bitrateKbps: 1, key: 'SECRET' } as never })
    expect(json).not.toContain('SECRET')
    expect(json).not.toContain('"key"')
  })

  it('rejects garbage and newer versions with a Vietnamese message', () => {
    expect(parseProject('not json').ok).toBe(false)
    expect(parseProject('{"app":"other"}').ok).toBe(false)
    const newer = parseProject(JSON.stringify({ app: 'MTMix', version: 99, inputs: [] }))
    expect(newer.ok).toBe(false)
  })

  it('drops malformed inputs but keeps valid ones, and fills defaults', () => {
    const raw = JSON.stringify({
      app: 'MTMix',
      version: 1,
      inputs: [{ id: 'c', kind: 'color', name: 'Nền', color: '#fff' }, { id: 'x', kind: 'bogus' }, 5],
      overlays: []
    })
    const out = parseProject(raw)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.project.inputs).toHaveLength(1)
    expect(out.project.inputs[0].audio).toEqual({ gainDb: 0, muted: false, followVideo: false })
    expect(out.project.overlays).toHaveLength(4)
    expect(out.project.durationMs).toBe(500)
  })

  it('migrates legacy volume to gainDb and round-trips master audio', () => {
    const raw = JSON.stringify({
      app: 'MTMix',
      version: 1,
      inputs: [{ id: 'v', kind: 'video', audio: { volume: 0.5, muted: true } }],
      audio: { master: { db: -6, muted: true } }
    })
    const out = parseProject(raw)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.project.inputs[0].audio.gainDb).toBeCloseTo(-6.02, 1)
    expect(out.project.inputs[0].audio.muted).toBe(true)
    expect(out.project.masterAudio).toEqual({ db: -6, muted: true })

    const json = serializeProject(createInitialState(), { stream: { url: 'u', bitrateKbps: 1 }, audio: { db: -3, muted: false } })
    const back = parseProject(json)
    expect(back.ok && back.project.masterAudio).toEqual({ db: -3, muted: false })
  })
})

describe('project file: input kinds mở rộng', () => {
  const load = (inputs: unknown[]) => {
    const r = parseProject(JSON.stringify({ app: 'MTMix', version: 1, inputs }))
    if (!r.ok) throw new Error(r.error)
    return r.project.inputs as unknown as Array<Record<string, unknown>>
  }

  it('mọi loại mới round-trip và giữ đường dẫn', () => {
    let s = createInitialState()
    const specs: Array<[Parameters<typeof makeInput>[0], Record<string, unknown>]> = [
      ['list', { paths: ['a.mp4', 'b.mp4'] }],
      ['audioFile', { path: 'x.mp3' }],
      ['audioDevice', { deviceId: 'mic1', deviceLabel: 'Mic' }],
      ['photos', { paths: ['1.png', '2.png'] }],
      ['colorBars', { tone: true }],
      ['animatedImage', { path: 'a.gif' }],
      ['virtual', { targetId: 'v', zoom: 2 }],
      ['stream', { url: 'rtmp://h/app/KEY' }],
      ['browser', { url: 'https://example.com' }],
      ['powerpoint', { path: 'deck.pptx', slide: 3 }]
    ]
    specs.forEach(([k, extra], i) => {
      s = reduce(s, { type: 'addInput', input: makeInput(k, `i${i}`, extra) })
    })
    const out = load(s.inputs as unknown[])
    // list.playing luôn bị tắt; so sánh phần còn lại
    expect(out.map((i) => i.kind)).toEqual(specs.map(([k]) => k))
    expect(out[0].paths).toEqual(['a.mp4', 'b.mp4'])
    expect(out[3].paths).toEqual(['1.png', '2.png'])
    expect(out[5].path).toBe('a.gif')
    expect(out[7].url).toBe('rtmp://h/app/KEY')
    expect(out[9].slide).toBe(3)
    expect(out[4].tone).toBe(true)
  })

  it('powerpoint: nhớ path + mode + slide; tệp cũ (không có mode) và mode lạ về live', () => {
    const base = makeInput('powerpoint', 'p', { path: 'deck.pptx', slide: 4, mode: 'static' })
    expect(load([base])[0]).toMatchObject({ path: 'deck.pptx', slide: 4, mode: 'static' })
    const { mode: _m, ...legacy } = base as unknown as Record<string, unknown>
    expect(load([legacy])[0].mode).toBe('live')
    expect(load([{ ...legacy, mode: 'weird' }])[0].mode).toBe('live')
  })

  it('browser: giữ đường dẫn tệp HTML và autoReload; tệp cũ không có autoReload mặc định bật', () => {
    const path = 'C:\\Đồ hoạ\\bảng điểm.html'
    const b = makeInput('browser', 'b', { url: path, autoReload: false })
    expect(load([b])[0]).toMatchObject({ url: path, autoReload: false })
    const { autoReload: _a, ...legacy } = b as unknown as Record<string, unknown>
    expect(load([legacy])[0]).toMatchObject({ url: path, autoReload: true })
  })

  it('luôn tắt cờ đang chạy và reset cmdIndex khi nạp', () => {
    const d = (t: string, extra: object) => ({ id: t, name: t, kind: 'titleTemplate', template: t, ...extra })
    const out = load([
      { ...makeInput('list', 'l', { paths: ['a', 'b', 'c'], playing: true, cmdIndex: 2, index: 9 }) },
      { ...makeInput('photos', 'p', { paths: ['a'], playing: true }) },
      d('ticker', { playing: true }),
      d('countdown', { running: true }),
      d('scoreboard', { clockRunning: true })
    ])
    expect(out[0].playing).toBe(false)
    expect(out[0].cmdIndex).toBe(0)
    expect(out[0].index).toBe(2) // kẹp theo số mục
    expect(out[1].playing).toBe(false)
    expect(out[2].playing).toBe(false)
    expect(out[3].running).toBe(false)
    expect(out[4].clockRunning).toBe(false)
  })

  it('mẫu tiêu đề không hợp lệ về ticker; trường thiếu / sai kiểu lấy mặc định', () => {
    const out = load([
      { id: 't', kind: 'titleTemplate', template: 'bogus', speedPxPerSec: 'nhanh', junk: 1 },
      { id: 'c', kind: 'titleTemplate', template: 'clock', format: 'nope', utcOffsetMinutes: 420 },
      { id: 'a', kind: 'animatedImage', mode: 'weird', paths: ['x.png', 5, null], fps: 12 },
      { id: 'v', kind: 'virtual', crop: { x: 0.25, w: 'bad' }, targetId: 7 },
      { id: 's', kind: 'stream', protocol: 'ftp', mode: 'listen' }
    ])
    expect(out[0].template).toBe('ticker')
    expect(out[0].speedPxPerSec).toBe(140)
    expect(out[0]).not.toHaveProperty('junk')
    expect(out[1].format).toBe('HH:mm:ss')
    expect(out[1].utcOffsetMinutes).toBe(420)
    expect(out[2].mode).toBe('animated')
    expect(out[2].paths).toEqual(['x.png'])
    expect(out[2].fps).toBe(12)
    expect(out[3].crop).toEqual({ x: 0.25, y: 0, w: 1, h: 1 })
    expect(out[3].targetId).toBeNull()
    expect(out[4].protocol).toBe('rtmp')
    expect(out[4].mode).toBe('listen')
  })

  it('bỏ loại không biết', () => {
    expect(load([{ id: 'z', kind: 'hologram' }])).toEqual([])
  })

  describe('In/Out points', () => {
    const load = (input: Record<string, unknown>) => {
      const r = parseProject(JSON.stringify({ app: 'MTMix', version: 1, inputs: [input] }))
      if (!r.ok) throw new Error(r.error)
      return r.project.inputs[0] as unknown as { inSec: number; outSec: number }
    }
    it('defaults to 0/0 (whole file) for video and audioFile, including old projects', () => {
      expect(load({ id: 'v', kind: 'video', name: 'V', path: 'a.mp4' })).toMatchObject({ inSec: 0, outSec: 0 })
      expect(load({ id: 'a', kind: 'audioFile', name: 'A', path: 'a.mp3' })).toMatchObject({ inSec: 0, outSec: 0 })
    })
    it('round-trips valid points', () => {
      expect(load({ id: 'v', kind: 'video', name: 'V', path: 'a.mp4', inSec: 12.5, outSec: 40 })).toMatchObject({ inSec: 12.5, outSec: 40 })
      expect(load({ id: 'a', kind: 'audioFile', name: 'A', path: 'a.mp3', inSec: 3, outSec: 9 })).toMatchObject({ inSec: 3, outSec: 9 })
    })
    it('sanitizes negative, NaN-like and inverted points', () => {
      expect(load({ id: 'v', kind: 'video', name: 'V', path: 'a.mp4', inSec: -4, outSec: 10 })).toMatchObject({ inSec: 0, outSec: 10 })
      expect(load({ id: 'v', kind: 'video', name: 'V', path: 'a.mp4', inSec: 30, outSec: 20 })).toMatchObject({ inSec: 30, outSec: 0 })
      expect(load({ id: 'v', kind: 'video', name: 'V', path: 'a.mp4', inSec: null, outSec: 'x' })).toMatchObject({ inSec: 0, outSec: 0 })
    })
  })
})
