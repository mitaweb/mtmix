import { describe, expect, it } from 'vitest'
import { slideshowFrame } from './slideshow'

describe('slideshowFrame', () => {
  // 3 slides, 5 s each, 1 s crossfade
  const f = (t: number, loop = true) => slideshowFrame(t, 3, 5000, 1000, loop)

  it('shows the first slide without fade early on', () => {
    expect(f(0)).toEqual({ index: 0, next: null, fade: 0, finished: false })
    expect(f(4000)).toMatchObject({ index: 0, next: null, fade: 0 })
  })
  it('crossfades during the last fadeMs of a slot', () => {
    const r = f(4500)
    expect(r.index).toBe(0)
    expect(r.next).toBe(1)
    expect(r.fade).toBeCloseTo(0.5)
  })
  it('advances at the interval boundary', () => {
    expect(f(5000)).toMatchObject({ index: 1, next: null, fade: 0 })
  })
  it('wraps around when looping', () => {
    expect(f(15_000)).toMatchObject({ index: 0 })
    const r = f(14_900)
    expect(r.index).toBe(2)
    expect(r.next).toBe(0)
  })
  it('stops on the last slide without loop', () => {
    expect(f(10_000, false)).toEqual({ index: 2, next: null, fade: 0, finished: true })
    expect(f(99_999, false).index).toBe(2)
  })
  it('clamps fade longer than the interval', () => {
    const r = slideshowFrame(2500, 2, 2000, 9000, true)
    expect(r.index).toBe(1)
    expect(r.fade).toBeCloseTo(0.25)
  })
  it('zero fade is a hard cut', () => {
    expect(slideshowFrame(4999, 2, 5000, 0, true)).toMatchObject({ index: 0, next: null, fade: 0 })
  })
  it('handles empty and single lists', () => {
    expect(slideshowFrame(100, 0, 5000, 1000, true).index).toBe(-1)
    expect(slideshowFrame(99_999, 1, 5000, 1000, true)).toMatchObject({ index: 0, next: null })
  })
})

import { skipElapsedMs } from './slideshow'

describe('skipElapsedMs', () => {
  it('next/prev căn đầu chu kỳ ảnh', () => {
    expect(skipElapsedMs(2500, 4, 1000, true, 1)).toBe(3000)
    expect(skipElapsedMs(2500, 4, 1000, true, -1)).toBe(1000)
  })
  it('loop vòng quanh hai đầu', () => {
    expect(skipElapsedMs(3200, 4, 1000, true, 1)).toBe(0)
    expect(skipElapsedMs(200, 4, 1000, true, -1)).toBe(3000)
  })
  it('không loop thì kẹp ở đầu / cuối', () => {
    expect(skipElapsedMs(3200, 4, 1000, false, 1)).toBe(3000)
    expect(skipElapsedMs(200, 4, 1000, false, -1)).toBe(0)
    expect(skipElapsedMs(9000, 4, 1000, false, -1)).toBe(2000)
  })
  it('một ảnh hoặc chu kỳ không hợp lệ thì về 0', () => {
    expect(skipElapsedMs(500, 1, 1000, true, 1)).toBe(0)
    expect(skipElapsedMs(500, 3, 0, true, 1)).toBe(0)
  })
})
