import { describe, expect, it } from 'vitest'
import { clampCrop, FULL_CROP, viewWindow, virtualMapping } from './virtualCrop'

describe('clampCrop', () => {
  it('keeps the crop inside the frame', () => {
    expect(clampCrop({ x: 0.9, y: -1, w: 0.5, h: 2 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 })
  })
  it('enforces a minimum size', () => {
    const c = clampCrop({ x: 0, y: 0, w: 0, h: NaN })
    expect(c.w).toBeCloseTo(0.01)
    expect(c.h).toBeCloseTo(0.01)
  })
})

describe('viewWindow', () => {
  it('is the crop itself at zoom 1', () => {
    expect(viewWindow({ x: 0.2, y: 0.1, w: 0.5, h: 0.6 }, 1, 0.7, -0.3)).toEqual({ x: 0.2, y: 0.1, w: 0.5, h: 0.6 })
  })
  it('zooms around the centre with pan 0', () => {
    const w = viewWindow(FULL_CROP, 2, 0, 0)
    expect(w).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  })
  it('pans to the edges and clamps pan', () => {
    expect(viewWindow(FULL_CROP, 4, -1, 1)).toEqual({ x: 0, y: 0.75, w: 0.25, h: 0.25 })
    expect(viewWindow(FULL_CROP, 4, 5, -5)).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.25 })
  })
  it('treats zoom below 1 as 1', () => {
    expect(viewWindow(FULL_CROP, 0.3, 0, 0)).toEqual(FULL_CROP)
  })
})

describe('virtualMapping', () => {
  const rect = { x: 0, y: 0, w: 1920, h: 1080 }
  it('is the identity for the full window', () => {
    const m = virtualMapping(rect, FULL_CROP)
    expect(m.dest).toEqual(rect)
    expect(m.target).toEqual(rect)
  })
  it('scales the target up and offsets it for a right-half crop', () => {
    const m = virtualMapping(rect, { x: 0.5, y: 0, w: 0.5, h: 1 })
    // 0.5 x 1 of a 16:9 frame is 960x1080 => pillarboxed
    expect(m.dest.h).toBeCloseTo(1080)
    expect(m.dest.w).toBeCloseTo(960)
    expect(m.dest.x).toBeCloseTo(480)
    expect(m.target.w).toBeCloseTo(1920)
    expect(m.target.x).toBeCloseTo(480 - 960)
  })
  it('a centred 2x zoom keeps the frame aspect and fills the rect', () => {
    const m = virtualMapping(rect, viewWindow(FULL_CROP, 2, 0, 0))
    expect(m.dest).toEqual(rect)
    expect(m.target.w).toBeCloseTo(3840)
    expect(m.target.x).toBeCloseTo(-960)
    expect(m.target.y).toBeCloseTo(-540)
  })
  it('respects the rect offset', () => {
    const m = virtualMapping({ x: 100, y: 50, w: 200, h: 100 }, FULL_CROP)
    expect(m.target).toEqual({ x: 100, y: 50, w: 200, h: 100 })
  })
})
