import { describe, expect, it } from 'vitest'
import {
  StallDetector,
  applyStallEvent,
  recentStalls,
  describeCauses,
  logsToDelete,
  parseCapture,
  perfLogName,
  shouldWriteLine,
  summarizeGaps,
  summarizeInputs,
  type RendererPerf
} from './perf'

const gaps = (o: Partial<ReturnType<typeof summarizeGaps>> = {}) => ({ count: 30, fps: 30, p95: 34, max: 40, over100: 0, ...o })
const renderer = (o: Partial<RendererPerf> = {}): RendererPerf => ({
  elapsedMs: 1000,
  visible: true,
  raf: gaps({ fps: 60, count: 60 }),
  prog: gaps(),
  mirror: null,
  longTasks: { count: 0, maxMs: 0 },
  heapMB: 100,
  outputDisplayId: null,
  inputs: { kinds: {}, videosPlaying: 0, ppt: null },
  ...o
})

describe('summarizeGaps', () => {
  it('empty -> zeros', () => {
    expect(summarizeGaps([], 1000)).toEqual({ count: 0, fps: 0, p95: 0, max: 0, over100: 0 })
  })
  it('computes fps, max, p95 and gaps over 100 ms', () => {
    const g = [...Array(19).fill(33), 250]
    const s = summarizeGaps(g, 1000)
    expect(s.count).toBe(20)
    expect(s.fps).toBe(20)
    expect(s.max).toBe(250)
    expect(s.over100).toBe(1)
    expect(s.p95).toBe(33)
  })
  it('p95 ignores a single outlier among many', () => {
    const g = [...Array(99).fill(16), 300]
    expect(summarizeGaps(g, 1500).p95).toBe(16)
  })
})

describe('summarizeInputs', () => {
  it('counts kinds, playing videos and ppt live state', () => {
    const s = summarizeInputs(
      [
        { id: 'a', kind: 'video', playing: true },
        { id: 'b', kind: 'video', playing: false },
        { id: 'c', kind: 'list', playing: true },
        { id: 'd', kind: 'powerpoint', mode: 'live' },
        { id: 'e', kind: 'color' }
      ],
      (id) => (id === 'd' ? 'running' : undefined)
    )
    expect(s).toEqual({ kinds: { video: 2, list: 1, powerpoint: 1, color: 1 }, videosPlaying: 2, ppt: 'running' })
  })
  it('ppt null when no live powerpoint input', () => {
    expect(summarizeInputs([{ id: 'x', kind: 'powerpoint', mode: 'static' }], () => 'running').ppt).toBeNull()
  })
})

describe('StallDetector', () => {
  const warm = (d: StallDetector): void => {
    for (let i = 0; i < 3; i++) d.update(renderer())
  }
  it('healthy samples are not stalls', () => {
    const d = new StallDetector()
    for (let i = 0; i < 10; i++) expect(d.update(renderer()).stalled).toBe(false)
  })
  it('ignores the warm-up seconds', () => {
    const d = new StallDetector()
    expect(d.update(renderer({ prog: gaps({ count: 0, fps: 0, max: 0 }) })).stalled).toBe(false)
  })
  it('program gap over 200 ms is a stall', () => {
    const d = new StallDetector()
    warm(d)
    const r = d.update(renderer({ prog: gaps({ max: 450 }) }))
    expect(r.stalled).toBe(true)
    expect(r.reasons).toContain('program-gap')
  })
  it('program cadence below 20 fps is a stall', () => {
    const d = new StallDetector()
    warm(d)
    const r = d.update(renderer({ prog: gaps({ fps: 14, count: 14 }) }))
    expect(r.reasons).toContain('program-fps')
  })
  it('UI rAF gap while Program keeps running is a UI pause, not a stall (projector unaffected)', () => {
    const d = new StallDetector()
    warm(d)
    expect(d.update(renderer({ raf: gaps({ max: 500 }), visible: false })).uiPause).toBe(false)
    const v = d.update(renderer({ raf: gaps({ count: 33, fps: 33, max: 917 }) }))
    expect(v.stalled).toBe(false)
    expect(v.uiPause).toBe(true)
    expect(v.reasons).toEqual([])
  })
  it('UI gap together with a Program gap is a stall', () => {
    const d = new StallDetector()
    warm(d)
    const v = d.update(renderer({ raf: gaps({ max: 500 }), prog: gaps({ max: 450 }) }))
    expect(v.stalled).toBe(true)
    expect(v.reasons).toContain('program-gap')
  })
  it('rAF throttled to ~1 Hz (window occluded) is not a stall while Program keeps running', () => {
    const d = new StallDetector()
    warm(d)
    expect(d.update(renderer({ raf: gaps({ count: 1, fps: 1, max: 1000 }) })).stalled).toBe(false)
  })
  it('long task of 200 ms or more is a stall', () => {
    const d = new StallDetector()
    warm(d)
    expect(d.update(renderer({ longTasks: { count: 1, maxMs: 410 } })).reasons).toContain('long-task')
    expect(d.update(renderer({ longTasks: { count: 1, maxMs: 80 } })).stalled).toBe(false)
  })
  it('missing renderer sample is a stall', () => {
    const d = new StallDetector()
    warm(d)
    expect(d.update(null).reasons).toContain('renderer-silent')
  })
  it('marks only the first stalled second of an episode as new', () => {
    const d = new StallDetector()
    warm(d)
    const bad = renderer({ prog: gaps({ max: 450 }) })
    expect(d.update(bad).newEpisode).toBe(true)
    expect(d.update(bad).newEpisode).toBe(false)
    d.update(renderer())
    expect(d.update(bad).newEpisode).toBe(true)
  })
})

describe('describeCauses', () => {
  const base = { sysCpuPct: 20, onBattery: false, outputHz: 60, gpuPct: 10, topProcs: null, freeMemPct: 50, longTaskMs: 0 }
  it('reports high total CPU with the heavy foreign processes', () => {
    const c = describeCauses({
      ...base,
      sysCpuPct: 95,
      topProcs: [
        { name: 'OneDrive', cpu: 30 },
        { name: 'electron', cpu: 20 },
        { name: 'MsMpEng', cpu: 18 },
        { name: 'tiny', cpu: 2 }
      ]
    })
    expect(c[0]).toBe('CPU tổng 95% - tiến trình nặng: OneDrive, MsMpEng')
  })
  it('reports battery, slow secondary display and GPU', () => {
    const c = describeCauses({ ...base, onBattery: true, outputHz: 30, gpuPct: 100 })
    expect(c).toContain('Đang chạy pin')
    expect(c).toContain('Màn hình 2: 30 Hz')
    expect(c).toContain('GPU 100%')
  })
  it('reports low free RAM and UI thread hang', () => {
    const c = describeCauses({ ...base, freeMemPct: 5, longTaskMs: 420 })
    expect(c).toContain('RAM trống chỉ 5%')
    expect(c).toContain('Luồng giao diện treo 420 ms')
  })
  it('falls back when nothing stands out', () => {
    expect(describeCauses(base)).toEqual(['Chưa rõ nguyên nhân'])
  })
})

describe('log files', () => {
  it('names files by local start time', () => {
    expect(perfLogName(new Date(2026, 11, 4, 9, 5))).toBe('perf-20261204-0905.jsonl')
  })
  it('keeps the newest N and ignores foreign files', () => {
    const names = ['perf-20261201-1000.jsonl', 'notes.txt', 'perf-20261203-1000.jsonl', 'perf-20261202-1000.jsonl']
    expect(logsToDelete(names, 2)).toEqual(['perf-20261201-1000.jsonl'])
    expect(logsToDelete(names, 10)).toEqual([])
  })
  it('caps per-second lines at the soft limit and everything at the hard limit', () => {
    const MB = 1024 * 1024
    expect(shouldWriteLine('sec', 5 * MB)).toBe(true)
    expect(shouldWriteLine('sec', 21 * MB)).toBe(false)
    expect(shouldWriteLine('stall', 21 * MB)).toBe(true)
    expect(shouldWriteLine('stall', 25 * MB)).toBe(false)
  })
})

describe('parseCapture', () => {
  it('aggregates processes by name (strip #n), normalises by cores, top N', () => {
    const out = JSON.stringify({
      p: [
        ['chrome', 1, 100],
        ['chrome#2', 2, 60],
        ['OneDrive', 3, 40],
        ['x', 4, 10]
      ],
      g: []
    })
    const r = parseCapture(out, 8, 2)
    expect(r.top).toEqual([
      { name: 'chrome', cpu: 20 },
      { name: 'OneDrive', cpu: 5 }
    ])
  })
  it('gpu: sums per engine instance, max per engine type', () => {
    const out = JSON.stringify({
      p: [],
      g: [
        ['pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D', 30],
        ['pid_2_luid_0x0_0x1_phys_0_eng_0_engtype_3D', 25],
        ['pid_2_luid_0x0_0x1_phys_0_eng_3_engtype_VideoDecode', 12]
      ]
    })
    const r = parseCapture(out, 8, 8)
    expect(r.gpu.maxPct).toBe(55)
    expect(r.gpu.engines).toEqual([
      { engine: '3D', pct: 55 },
      { engine: 'VideoDecode', pct: 12 }
    ])
  })
  it('bad json -> empty', () => {
    expect(parseCapture('garbage', 8, 8)).toEqual({ top: [], gpu: { maxPct: 0, engines: [] } })
  })
})

describe('stall list (status bar badge)', () => {
  it('new events append, non-new events refine the last episode causes', () => {
    let l = applyStallEvent([], { at: 1000, isNew: true, causes: ['a'] })
    l = applyStallEvent(l, { at: 2000, isNew: false, causes: ['b'] })
    expect(l).toEqual([{ at: 1000, causes: ['b'] }])
    l = applyStallEvent(l, { at: 9000, isNew: true, causes: ['c'] })
    expect(l).toHaveLength(2)
  })
  it('a refine with no episode is ignored', () => {
    expect(applyStallEvent([], { at: 1, isNew: false, causes: ['x'] })).toEqual([])
  })
  it('counts only the last minute and exposes the latest', () => {
    const l = [
      { at: 1000, causes: ['old'] },
      { at: 100_000, causes: ['x'] },
      { at: 130_000, causes: ['y'] }
    ]
    expect(recentStalls(l, 150_000)).toEqual({ count: 2, last: { at: 130_000, causes: ['y'] } })
    expect(recentStalls(l, 400_000)).toEqual({ count: 0, last: null })
  })
  it('keeps the list bounded', () => {
    let l: Array<{ at: number; causes: string[] }> = []
    for (let i = 0; i < 80; i++) l = applyStallEvent(l, { at: i, isNew: true, causes: [] })
    expect(l.length).toBe(50)
    expect(l[49].at).toBe(79)
  })
})

describe('formatLoad (thanh trạng thái CPU / RAM)', async () => {
  const { formatLoad } = await import('./perf')
  it('CPU MTMix và CPU máy theo % toàn máy, RAM theo GB', () => {
    expect(formatLoad({ appCpu: 1.14, sysCpu: 15.06, appMemMB: 612, freeMB: 19000, totalMB: 32373 })).toEqual({
      appCpu: '1%',
      sysCpu: '15%',
      appMem: '0.6 GB',
      sysMem: '13.1/31.6 GB',
      sysMemPct: 41
    })
  })
  it('chưa có số liệu CPU máy thì hiện gạch ngang', () => {
    expect(formatLoad({ appCpu: 0, sysCpu: null, appMemMB: 0, freeMB: 0, totalMB: 0 }).sysCpu).toBe('–')
  })
})
