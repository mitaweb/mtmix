import { describe, expect, it } from 'vitest'
import { computePeaks, meterFraction, peakAt, smoothLevel } from './level'

describe('meterFraction', () => {
  it('maps -60..0 dB to 0..1', () => {
    expect(meterFraction(-60)).toBe(0)
    expect(meterFraction(-30)).toBeCloseTo(0.5)
    expect(meterFraction(0)).toBe(1)
    expect(meterFraction(6)).toBe(1)
    expect(meterFraction(-Infinity)).toBe(0)
    expect(meterFraction(-100)).toBe(0)
  })
})

describe('computePeaks / peakAt', () => {
  it('takes the max absolute value per bucket', () => {
    const p = computePeaks(Float32Array.from([0.1, -0.5, 0.2, 0.3, -0.9, 0.0]), 3)
    expect(Array.from(p).map((v) => +v.toFixed(2))).toEqual([0.5, 0.3, 0.9])
  })
  it('handles empty input', () => {
    expect(Array.from(computePeaks(new Float32Array(0), 4))).toEqual([0, 0, 0, 0])
  })
  it('looks up the level at a time', () => {
    const p = [0, 0, 1, 0, 0, 0, 0, 0, 0, 0]
    expect(peakAt(p, 2500, 10_000)).toBe(1) // bucket 2
    expect(peakAt(p, 5500, 10_000)).toBe(0)
    expect(peakAt(p, 99_999, 10_000)).toBe(0)
    expect(peakAt([], 10, 100)).toBe(0)
  })
})

describe('smoothLevel', () => {
  it('rises instantly and falls at a bounded rate', () => {
    expect(smoothLevel(0.2, 0.8, 16)).toBe(0.8)
    expect(smoothLevel(0.8, 0, 100, 1)).toBeCloseTo(0.7)
    expect(smoothLevel(0.05, 0, 1000, 1)).toBe(0)
  })
})
