import { describe, expect, it } from 'vitest'
import {
  dbToGain, gainToDb, posToDb, dbToPos, measureLevel, initialPeakHold, updatePeakHold,
  meterZone, clampDb, formatDb, MIN_DB, MAX_FADER_DB
} from './math'

describe('dB <-> gain', () => {
  it('0 dB is unity, -6 dB about half', () => {
    expect(dbToGain(0)).toBeCloseTo(1)
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3)
    expect(dbToGain(20)).toBeCloseTo(10)
  })
  it('-Infinity is silence and round trips', () => {
    expect(dbToGain(-Infinity)).toBe(0)
    expect(gainToDb(0)).toBe(-Infinity)
    expect(gainToDb(dbToGain(-12))).toBeCloseTo(-12)
  })
})

describe('fader curve', () => {
  it('endpoints', () => {
    expect(posToDb(0)).toBe(-Infinity)
    expect(posToDb(0.75)).toBeCloseTo(0)
    expect(posToDb(1)).toBeCloseTo(MAX_FADER_DB)
  })
  it('is monotonic', () => {
    let prev = -Infinity
    for (let p = 0.01; p <= 1; p += 0.01) {
      const d = posToDb(p)
      expect(d).toBeGreaterThan(prev)
      prev = d
    }
  })
  it('inverse round trip', () => {
    for (const db of [-60, -40, -20, -6, 0, 3, 10]) expect(posToDb(dbToPos(db))).toBeCloseTo(db, 5)
    expect(dbToPos(-Infinity)).toBe(0)
    expect(dbToPos(100)).toBe(1)
  })
  it('clamps out of range positions', () => {
    expect(posToDb(2)).toBeCloseTo(MAX_FADER_DB)
    expect(posToDb(-1)).toBe(-Infinity)
  })
})

describe('measureLevel', () => {
  it('silence is MIN_DB', () => {
    expect(measureLevel(new Float32Array(128))).toEqual({ peakDb: MIN_DB, rmsDb: MIN_DB })
  })
  it('full-scale square is 0 dBFS', () => {
    const l = measureLevel(new Float32Array(64).fill(1))
    expect(l.peakDb).toBeCloseTo(0)
    expect(l.rmsDb).toBeCloseTo(0)
  })
  it('sine has rms 3 dB below peak', () => {
    const buf = new Float32Array(4800)
    for (let i = 0; i < buf.length; i++) buf[i] = Math.sin((2 * Math.PI * i * 10) / buf.length)
    const l = measureLevel(buf)
    expect(l.peakDb).toBeCloseTo(0, 1)
    expect(l.rmsDb).toBeCloseTo(-3.01, 1)
  })
  it('empty buffer is MIN_DB', () => {
    expect(measureLevel(new Float32Array(0)).peakDb).toBe(MIN_DB)
  })
})

describe('peak hold', () => {
  it('rises instantly, holds, then decays', () => {
    let s = initialPeakHold()
    s = updatePeakHold(s, -10, 0)
    expect(s.db).toBe(-10)
    s = updatePeakHold(s, -40, 500)
    expect(s.db).toBe(-10)
    s = updatePeakHold(s, -40, 2000, 1000, 20)
    expect(s.db).toBeLessThan(-10)
    const after = updatePeakHold(s, -90, 3000, 1000, 20)
    expect(after.db).toBeCloseTo(s.db - 20, 5)
  })
  it('never decays below current level', () => {
    let s = updatePeakHold(initialPeakHold(), -10, 0)
    s = updatePeakHold(s, -12, 100000, 1000, 20)
    expect(s.db).toBe(-12)
  })
})

describe('meterZone', () => {
  it('thresholds', () => {
    expect(meterZone(-30)).toBe('green')
    expect(meterZone(-18)).toBe('amber')
    expect(meterZone(-7)).toBe('amber')
    expect(meterZone(-6)).toBe('red')
    expect(meterZone(0)).toBe('red')
  })
})

describe('helpers', () => {
  it('clampDb and formatDb', () => {
    expect(clampDb(50)).toBe(MAX_FADER_DB)
    expect(clampDb(-200)).toBe(-Infinity)
    expect(formatDb(-Infinity)).toBe('-∞')
    expect(formatDb(0)).toBe('0.0')
    expect(formatDb(3)).toBe('+3.0')
    expect(formatDb(-12.34)).toBe('-12.3')
  })
})
