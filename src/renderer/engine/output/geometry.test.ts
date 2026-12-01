import { describe, expect, it } from 'vitest'
import { buildOutputFeatures, letterboxRect, parseOutputFeatures } from './geometry'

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
