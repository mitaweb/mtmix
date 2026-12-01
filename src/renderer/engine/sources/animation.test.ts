import { describe, expect, it } from 'vitest'
import { buildTimeline, frameAtTime, normalizeFrameMs, sequenceDurations } from './animation'

describe('frameAtTime', () => {
  const tl = buildTimeline([100, 200, 300]) // ends 100, 300, 600
  it('finds the frame for a time', () => {
    expect(frameAtTime(tl, 0, true)).toBe(0)
    expect(frameAtTime(tl, 99, true)).toBe(0)
    expect(frameAtTime(tl, 100, true)).toBe(1)
    expect(frameAtTime(tl, 299, true)).toBe(1)
    expect(frameAtTime(tl, 300, true)).toBe(2)
  })
  it('wraps when looping', () => {
    expect(frameAtTime(tl, 600, true)).toBe(0)
    expect(frameAtTime(tl, 750, true)).toBe(1)
  })
  it('holds the last frame without loop', () => {
    expect(frameAtTime(tl, 9999, false)).toBe(2)
  })
  it('handles negative time and empty timelines', () => {
    expect(frameAtTime(tl, -5, true)).toBe(0)
    expect(frameAtTime(buildTimeline([]), 10, true)).toBe(-1)
  })
  it('replaces tiny delays with 100 ms', () => {
    expect(normalizeFrameMs(0)).toBe(100)
    expect(normalizeFrameMs(10)).toBe(100)
    expect(normalizeFrameMs(40)).toBe(40)
    expect(buildTimeline([0, 0]).total).toBe(200)
  })
})

describe('sequenceDurations', () => {
  it('gives equal durations from fps', () => {
    expect(sequenceDurations(3, 25)).toEqual([40, 40, 40])
    const tl = buildTimeline(sequenceDurations(5, 10))
    expect(frameAtTime(tl, 250, true)).toBe(2)
  })
})
