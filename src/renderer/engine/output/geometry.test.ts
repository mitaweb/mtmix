import { describe, expect, it } from 'vitest'
import { buildOutputFeatures, letterboxRect, capBackingSize, mirrorDestRect, outputBackingSize, parseOutputFeatures } from './geometry'

describe('letterboxRect', () => {
  it('pillarboxes 16:9 into 4:3', () => {
    expect(letterboxRect(1920, 1080, 1024, 768)).toEqual({ x: 0, y: 96, width: 1024, height: 576 })
  })
  it('letterboxes 16:9 into ultrawide', () => {
    const r = letterboxRect(1920, 1080, 2560, 1080)
    expect(r.width).toBe(1920)
    expect(r.x).toBe(320)
    expect(r.y).toBe(0)
  })
  it('exact fit and degenerate', () => {
    expect(letterboxRect(1920, 1080, 3840, 2160)).toEqual({ x: 0, y: 0, width: 3840, height: 2160 })
    expect(letterboxRect(0, 1080, 100, 100)).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })
})

describe('features', () => {
  it('round-trips, including negative coords', () => {
    const f = buildOutputFeatures(5, { x: -1920, y: 0, width: 1920, height: 1080 })
    expect(f).toContain('display=5')
    expect(parseOutputFeatures(f)).toEqual({ display: 5, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } })
  })
  it('handles missing parts', () => {
    expect(parseOutputFeatures('popup=yes')).toEqual({ display: null, bounds: null })
  })
})

describe('outputBackingSize', () => {
  it('scales css size by devicePixelRatio and rounds', () => {
    expect(outputBackingSize(1920, 1080, 1)).toEqual({ width: 1920, height: 1080 })
    expect(outputBackingSize(1280, 720, 1.5)).toEqual({ width: 1920, height: 1080 })
    expect(outputBackingSize(1023.4, 767.6, 1)).toEqual({ width: 1023, height: 768 })
  })
  it('never returns zero or non-finite sizes (minimised/hidden window)', () => {
    expect(outputBackingSize(0, 0, 1)).toEqual({ width: 1, height: 1 })
    expect(outputBackingSize(800, 600, 0)).toEqual({ width: 800, height: 600 })
    expect(outputBackingSize(Number.NaN, 600, Number.NaN)).toEqual({ width: 1, height: 600 })
  })
})

describe('mirrorDestRect', () => {
  it('letterboxes the program into the backing canvas with integer pixels', () => {
    expect(mirrorDestRect(1920, 1080, 1024, 768)).toEqual({ x: 0, y: 96, width: 1024, height: 576 })
    expect(mirrorDestRect(1920, 1080, 1921, 1081)).toEqual({ x: 0, y: 0, width: 1921, height: 1081 })
  })
  it('falls back to the full canvas while the program size is unknown', () => {
    expect(mirrorDestRect(0, 0, 800, 600)).toEqual({ x: 0, y: 0, width: 800, height: 600 })
  })
})

describe('capBackingSize', () => {
  it('keeps sizes that are not larger than the source', () => {
    expect(capBackingSize({ width: 1280, height: 720 }, 1920, 1080)).toEqual({ width: 1280, height: 720 })
    expect(capBackingSize({ width: 1920, height: 1080 }, 1920, 1080)).toEqual({ width: 1920, height: 1080 })
  })
  it('downscales a 4K backing store (1280x720 css at dpr 3) to the 1080p source, keeping aspect', () => {
    expect(capBackingSize({ width: 3840, height: 2160 }, 1920, 1080)).toEqual({ width: 1920, height: 1080 })
    expect(capBackingSize({ width: 2880, height: 1920 }, 1920, 1080)).toEqual({ width: 1920, height: 1280 })
  })
  it('does nothing while the source size is unknown', () => {
    expect(capBackingSize({ width: 3840, height: 2160 }, 0, 0)).toEqual({ width: 3840, height: 2160 })
  })
})

describe('shouldMirror (giới hạn số lần chép sang Output)', async () => {
  const { shouldMirror, OUTPUT_MIRROR_FPS } = await import('./geometry')
  const interval = 1000 / OUTPUT_MIRROR_FPS
  it('Output tối đa 30 khung/giây: compositor 60 Hz thì chỉ chép một nửa số khung', () => {
    expect(OUTPUT_MIRROR_FPS).toBe(30)
    let last = -Infinity
    let copies = 0
    for (let i = 0; i < 60; i++) {
      const now = i * (1000 / 60)
      if (shouldMirror(now, last)) {
        copies++
        last = now
      }
    }
    expect(copies).toBe(30)
  })
  it('nhịp chậm hơn 30 (cửa sổ chính thu nhỏ) thì khung nào cũng chép', () => {
    expect(shouldMirror(1000, 1000 - interval)).toBe(true)
    expect(shouldMirror(1000, 1000 - 40)).toBe(true)
  })
  it('lần đầu luôn chép', () => {
    expect(shouldMirror(0, -Infinity)).toBe(true)
  })
})
