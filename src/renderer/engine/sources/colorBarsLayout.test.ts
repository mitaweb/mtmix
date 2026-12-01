import { describe, expect, it } from 'vitest'
import { smpteHdBars, TONE_GAIN } from './colorBarsLayout'

describe('smpteHdBars', () => {
  const bars = smpteHdBars()
  it('tiles the whole frame without gaps or overlap (areas sum to 1)', () => {
    const area = bars.reduce((s, b) => s + b.w * b.h, 0)
    expect(area).toBeCloseTo(1, 6)
  })
  it('keeps every rect inside 0..1', () => {
    for (const b of bars) {
      expect(b.x).toBeGreaterThanOrEqual(-1e-9)
      expect(b.y).toBeGreaterThanOrEqual(-1e-9)
      expect(b.x + b.w).toBeLessThanOrEqual(1 + 1e-9)
      expect(b.y + b.h).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
  it('starts with 40% grey, then 75% white, yellow, cyan, green, magenta, red, blue', () => {
    const top = bars.filter((b) => b.y === 0).sort((a, b) => a.x - b.x)
    expect(top.map((b) => b.color)).toEqual(['#666666', '#BFBFBF', '#BFBF00', '#00BFBF', '#00BF00', '#BF00BF', '#BF0000', '#0000BF', '#666666'])
    expect(top[0].w).toBeCloseTo(240 / 1920)
  })
})

describe('tone level', () => {
  it('-20 dBFS is 0.1 linear', () => {
    expect(TONE_GAIN).toBeCloseTo(0.1, 6)
  })
})
