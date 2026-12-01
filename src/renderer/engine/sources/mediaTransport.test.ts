import { describe, expect, it } from 'vitest'
import { MediaTransport, type MediaLike } from './mediaTransport'

type Fake = { -readonly [K in keyof MediaLike]: MediaLike[K] } & { fire(ev: string): void; fastCalls: number[]; plays: number }

function fakeEl(over: Partial<Fake> = {}): Fake {
  const handlers = new Map<string, Array<() => void>>()
  const el = {
    currentTime: 0,
    duration: 60,
    paused: false,
    ended: false,
    seeking: false,
    loop: false,
    fastCalls: [] as number[],
    plays: 0,
    pause() {
      el.paused = true
    },
    play() {
      el.paused = false
      el.plays++
      return Promise.resolve()
    },
    addEventListener(ev: string, fn: () => void) {
      handlers.set(ev, [...(handlers.get(ev) ?? []), fn])
    },
    removeEventListener() {},
    fire(ev: string) {
      handlers.get(ev)?.forEach((f) => f())
    },
    ...over
  }
  return el as never
}

describe('MediaTransport.seek', () => {
  it('sets currentTime clamped to the duration', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.seek(30)
    expect(el.currentTime).toBe(30)
    t.seek(500)
    expect(el.currentTime).toBe(60)
    t.seek(-4)
    expect(el.currentTime).toBe(0)
  })
  it('uses fastSeek when asked and available', () => {
    const el = fakeEl({ fastSeek: (s: number) => void el.fastCalls.push(s) })
    const t = new MediaTransport(el, { onStop: () => {} })
    t.seek(10, { fast: true })
    expect(el.fastCalls).toEqual([10])
    t.seek(12)
    expect(el.currentTime).toBe(12)
  })
  it('while a fast seek is in flight, only the latest target is applied after seeked', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.seek(5, { fast: true })
    el.seeking = true
    t.seek(10, { fast: true })
    t.seek(20, { fast: true })
    expect(el.currentTime).toBe(5)
    el.seeking = false
    el.fire('seeked')
    expect(el.currentTime).toBe(20)
  })
  it('a precise seek discards the pending fast target', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    el.seeking = true
    t.seek(10, { fast: true })
    t.seek(33)
    el.seeking = false
    el.fire('seeked')
    expect(el.currentTime).toBe(33)
  })
})

describe('MediaTransport window', () => {
  it('stops at Out without loop and reports it', () => {
    let stops = 0
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => stops++ })
    t.setWindow(10, 20, false)
    el.currentTime = 19.9
    t.tick()
    expect(stops).toBe(0)
    el.currentTime = 20.01
    t.tick()
    expect(stops).toBe(1)
    expect(el.paused).toBe(true)
    expect(el.currentTime).toBe(20)
  })
  it('loops back to In at Out', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.setWindow(10, 20, true)
    el.currentTime = 20.02
    t.tick()
    expect(el.currentTime).toBe(10)
    expect(el.paused).toBe(false)
  })
  it('delegates plain looping to the element only when there is no window', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.setWindow(0, 0, true)
    expect(el.loop).toBe(true)
    t.setWindow(5, 0, true)
    expect(el.loop).toBe(false)
  })
  it('restart goes to In; beforePlay rewinds from the end of the window', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.setWindow(10, 20, false)
    t.restart()
    expect(el.currentTime).toBe(10)
    el.currentTime = 20
    t.beforePlay()
    expect(el.currentTime).toBe(10)
    el.currentTime = 15
    t.beforePlay()
    expect(el.currentTime).toBe(15)
  })
  it('ended element with a loop and an In point restarts at In', () => {
    const el = fakeEl()
    const t = new MediaTransport(el, { onStop: () => {} })
    t.setWindow(10, 0, true)
    expect(t.handleEnded()).toBe(true)
    expect(el.currentTime).toBe(10)
    expect(el.plays).toBe(1)
    t.setWindow(0, 0, false)
    expect(t.handleEnded()).toBe(false)
  })
})

describe('MediaTransport.info', () => {
  it('reports position, duration and window; null duration -> null', () => {
    const el = fakeEl({ currentTime: 12 })
    const t = new MediaTransport(el, { onStop: () => {} })
    t.setWindow(5, 30, false)
    expect(t.info()).toMatchObject({ position: 12, duration: 60, inSec: 5, outSec: 30, playing: true, fps: null })
    const e2 = fakeEl({ duration: NaN })
    expect(new MediaTransport(e2, { onStop: () => {} }).info()).toBeNull()
  })
})
