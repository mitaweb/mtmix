import { describe, expect, it } from 'vitest'
import { fitContain } from './draw'

describe('fitContain', () => {
  const frame = { x: 0, y: 0, w: 1920, h: 1080 }
  it('letterboxes a 4:3 source in a 16:9 frame', () => {
    const r = fitContain(640, 480, frame)
    expect(r.h).toBeCloseTo(1080)
    expect(r.w).toBeCloseTo(1440)
    expect(r.x).toBeCloseTo(240)
    expect(r.y).toBeCloseTo(0)
  })
  it('pillarboxes a tall source and respects rect offset', () => {
    const r = fitContain(1000, 2000, { x: 10, y: 20, w: 200, h: 100 })
    expect(r.w).toBeCloseTo(50)
    expect(r.x).toBeCloseTo(10 + 75)
    expect(r.y).toBeCloseTo(20)
  })
  it('returns the frame for unknown source size', () => {
    expect(fitContain(0, 0, frame)).toEqual(frame)
  })
})
