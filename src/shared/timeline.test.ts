import { describe, expect, it } from 'vitest'
import {
  FpsEstimator,
  clampSeek,
  fractionToTime,
  frameStepTarget,
  formatClock,
  formatSpoken,
  normalizeWindow,
  playWindow,
  pointerToTime,
  stepAtTime,
  timeToFraction
} from './timeline'

describe('formatClock', () => {
  it('mm:ss', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(72.9)).toBe('01:12')
    expect(formatClock(239)).toBe('03:59')
  })
  it('h:mm:ss for >= 1h', () => {
    expect(formatClock(3725)).toBe('1:02:05')
  })
  it('guards bad numbers', () => {
    expect(formatClock(-3)).toBe('00:00')
    expect(formatClock(NaN)).toBe('00:00')
    expect(formatClock(Infinity)).toBe('00:00')
  })
})

describe('formatSpoken', () => {
  it('Vietnamese words', () => {
    expect(formatSpoken(72)).toBe('1 phút 12 giây')
    expect(formatSpoken(5)).toBe('5 giây')
    expect(formatSpoken(60)).toBe('1 phút')
    expect(formatSpoken(3725)).toBe('1 giờ 2 phút 5 giây')
    expect(formatSpoken(0)).toBe('0 giây')
  })
})

describe('pointerToTime', () => {
  it('maps x to time', () => {
    expect(pointerToTime(150, 100, 200, 60)).toBeCloseTo(15)
    expect(pointerToTime(200, 100, 200, 60)).toBeCloseTo(30)
  })
  it('clamps outside the bar', () => {
    expect(pointerToTime(50, 100, 200, 60)).toBe(0)
    expect(pointerToTime(999, 100, 200, 60)).toBe(60)
  })
  it('degenerate inputs give 0', () => {
    expect(pointerToTime(10, 0, 0, 60)).toBe(0)
    expect(pointerToTime(10, 0, 100, 0)).toBe(0)
    expect(pointerToTime(10, 0, 100, NaN)).toBe(0)
  })
  it('fraction helpers round-trip and clamp', () => {
    expect(timeToFraction(30, 60)).toBe(0.5)
    expect(timeToFraction(90, 60)).toBe(1)
    expect(timeToFraction(5, 0)).toBe(0)
    expect(fractionToTime(0.25, 80)).toBe(20)
  })
})

describe('clampSeek', () => {
  it('stays inside [0, duration]', () => {
    expect(clampSeek(-5, 60)).toBe(0)
    expect(clampSeek(70, 60)).toBe(60)
    expect(clampSeek(12, 60)).toBe(12)
  })
  it('keeps a hair before the end so a seek never lands in ended state when asked', () => {
    expect(clampSeek(60, 60, true)).toBeLessThan(60)
  })
  it('unknown duration: only non-negative', () => {
    expect(clampSeek(-1, NaN)).toBe(0)
    expect(clampSeek(7, NaN)).toBe(7)
  })
})

describe('normalizeWindow / playWindow', () => {
  it('0/0 means whole file', () => {
    expect(playWindow(0, 0, 60)).toEqual({ start: 0, end: 60, bounded: false })
  })
  it('in only', () => {
    expect(playWindow(10, 0, 60)).toEqual({ start: 10, end: 60, bounded: true })
  })
  it('in and out', () => {
    expect(playWindow(10, 20, 60)).toEqual({ start: 10, end: 20, bounded: true })
  })
  it('out beyond duration is clamped, out <= in is dropped', () => {
    expect(playWindow(0, 100, 60)).toEqual({ start: 0, end: 60, bounded: false })
    expect(normalizeWindow(30, 20)).toEqual({ inSec: 30, outSec: 0 })
    expect(normalizeWindow(-1, NaN)).toEqual({ inSec: 0, outSec: 0 })
  })
  it('unknown duration keeps end Infinity', () => {
    expect(playWindow(5, 0, NaN)).toEqual({ start: 5, end: Infinity, bounded: true })
  })
})

describe('stepAtTime', () => {
  const w = { start: 10, end: 20, bounded: true }
  it('continues inside the window', () => {
    expect(stepAtTime(15, w, false)).toEqual({ type: 'continue' })
  })
  it('at out: stop without loop', () => {
    expect(stepAtTime(20, w, false)).toEqual({ type: 'stop', at: 20 })
    expect(stepAtTime(20.4, w, false)).toEqual({ type: 'stop', at: 20 })
  })
  it('at out: jump to in with loop', () => {
    expect(stepAtTime(20, w, true)).toEqual({ type: 'seek', to: 10 })
  })
  it('before in while playing is left alone (user scrubbed there)', () => {
    expect(stepAtTime(3, w, false)).toEqual({ type: 'continue' })
  })
  it('unbounded window never intervenes', () => {
    expect(stepAtTime(59.9, { start: 0, end: 60, bounded: false }, false)).toEqual({ type: 'continue' })
  })
})

describe('frameStepTarget', () => {
  it('moves exactly one frame and lands mid-frame', () => {
    const t = frameStepTarget(1.0, 25, 1)
    expect(Math.floor(t * 25 + 1e-6)).toBe(26)
    const b = frameStepTarget(1.0, 25, -1)
    expect(Math.floor(b * 25 + 1e-6)).toBe(24)
  })
  it('repeated stepping advances one frame at a time', () => {
    let t = 0
    for (let i = 0; i < 10; i++) t = frameStepTarget(t, 30, 1)
    expect(Math.floor(t * 30 + 1e-6)).toBe(10)
  })
  it('never negative; falls back to 30 fps when unknown', () => {
    expect(frameStepTarget(0, 30, -1)).toBeGreaterThanOrEqual(0)
    expect(frameStepTarget(1, 0, 1)).toBeCloseTo(frameStepTarget(1, 30, 1))
  })
})

describe('FpsEstimator', () => {
  it('detects 25 fps and snaps to common rates', () => {
    const e = new FpsEstimator()
    for (let i = 0; i < 10; i++) e.push(i / 25, i)
    expect(e.fps).toBe(25)
  })
  it('detects 29.97', () => {
    const e = new FpsEstimator()
    for (let i = 0; i < 10; i++) e.push((i * 1001) / 30000, i)
    expect(e.fps).toBeCloseTo(29.97, 2)
  })
  it('ignores dropped-frame samples (presentedFrames jumps)', () => {
    const e = new FpsEstimator()
    e.push(0, 0)
    e.push(0.04, 1)
    e.push(0.12, 4)
    e.push(0.16, 5)
    e.push(0.2, 6)
    expect(e.fps).toBe(25)
  })
  it('unknown until enough samples', () => {
    expect(new FpsEstimator().fps).toBeNull()
  })
})
