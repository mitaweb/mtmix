import { describe, expect, it } from 'vitest'
import {
  computeTransitionFrame,
  progressFromTime,
  stepOverlayAlpha,
  type TransitionKind
} from './transitions'

const KINDS: TransitionKind[] = ['cut', 'fade', 'wipe', 'slide', 'zoom']

describe('computeTransitionFrame', () => {
  it('at progress 0 the outgoing picture is untouched and the incoming one is not visible', () => {
    for (const k of KINDS) {
      const f = computeTransitionFrame(k, 0)
      expect(f.outgoing).toMatchObject({ alpha: 1, scale: 1, offsetX: 0 })
      expect(f.outgoing.clip).toBeUndefined()
      const incomingHidden =
        f.incoming.alpha === 0 || f.incoming.clip?.w === 0 || Math.abs(f.incoming.offsetX) >= 1 || f.incomingBelow
      expect(incomingHidden).toBe(true)
    }
  })

  it('at progress 1 the incoming picture fully covers the frame', () => {
    for (const k of KINDS) {
      const f = computeTransitionFrame(k, 1)
      expect(f.incoming.alpha).toBe(1)
      expect(f.incoming.scale).toBeCloseTo(1)
      expect(f.incoming.offsetX).toBeCloseTo(0)
      expect(f.incoming.clip === undefined || (f.incoming.clip.w === 1 && f.incoming.clip.x === 0)).toBe(true)
    }
  })

  it('clamps progress outside 0..1', () => {
    expect(computeTransitionFrame('fade', -3)).toEqual(computeTransitionFrame('fade', 0))
    expect(computeTransitionFrame('fade', 7)).toEqual(computeTransitionFrame('fade', 1))
  })

  it('cut flips to the incoming picture only at the end', () => {
    expect(computeTransitionFrame('cut', 0.99).incoming.alpha).toBe(0)
    expect(computeTransitionFrame('cut', 1).incoming.alpha).toBe(1)
  })

  it('fade cross-fades: incoming alpha follows progress over an opaque outgoing', () => {
    const f = computeTransitionFrame('fade', 0.25)
    expect(f.incoming.alpha).toBeCloseTo(0.25)
    expect(f.outgoing.alpha).toBe(1)
    expect(f.incomingBelow).toBe(false)
  })

  it('wipe reveals the incoming picture left to right', () => {
    const f = computeTransitionFrame('wipe', 0.4)
    expect(f.incoming.clip).toEqual({ x: 0, y: 0, w: 0.4, h: 1 })
    expect(f.outgoing.clip).toBeUndefined()
  })

  it('slide pushes outgoing left while incoming enters from the right, with no gap', () => {
    const f = computeTransitionFrame('slide', 0.5)
    expect(f.outgoing.offsetX).toBeLessThan(0)
    expect(f.incoming.offsetX).toBeGreaterThan(0)
    expect(f.incoming.offsetX - f.outgoing.offsetX).toBeCloseTo(1)
  })

  it('zoom grows the outgoing picture and fades it over the incoming one', () => {
    const f = computeTransitionFrame('zoom', 0.5)
    expect(f.incomingBelow).toBe(true)
    expect(f.outgoing.scale).toBeGreaterThan(1)
    expect(f.outgoing.alpha).toBeLessThan(1)
  })

  it('is monotonic for slide offset and wipe width', () => {
    let prevSlide = -Infinity
    let prevWipe = -Infinity
    for (let i = 0; i <= 20; i++) {
      const p = i / 20
      const slide = -computeTransitionFrame('slide', p).outgoing.offsetX
      const wipe = computeTransitionFrame('wipe', p).incoming.clip!.w
      expect(slide).toBeGreaterThanOrEqual(prevSlide)
      expect(wipe).toBeGreaterThanOrEqual(prevWipe)
      prevSlide = slide
      prevWipe = wipe
    }
  })
})

describe('progressFromTime', () => {
  it('is linear in real time and clamped', () => {
    expect(progressFromTime(1000, 1000, 500)).toBe(0)
    expect(progressFromTime(1000, 1250, 500)).toBeCloseTo(0.5)
    expect(progressFromTime(1000, 9000, 500)).toBe(1)
    expect(progressFromTime(1000, 500, 500)).toBe(0)
    expect(progressFromTime(0, 10, 0)).toBe(1)
  })
})

describe('stepOverlayAlpha', () => {
  it('moves toward the target at 1/fadeMs per ms without overshoot', () => {
    expect(stepOverlayAlpha(0, 1, 100, 400)).toBeCloseTo(0.25)
    expect(stepOverlayAlpha(0.9, 1, 100, 400)).toBe(1)
    expect(stepOverlayAlpha(1, 0, 200, 400)).toBeCloseTo(0.5)
    expect(stepOverlayAlpha(0.1, 0, 400, 400)).toBe(0)
    expect(stepOverlayAlpha(0.5, 0.5, 100, 400)).toBe(0.5)
  })
})
