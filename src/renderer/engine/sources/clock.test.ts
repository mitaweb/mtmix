import { describe, expect, it } from 'vitest'
import { StopClock, TimerClock } from './clock'

function fake() {
  let t = 1000
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

describe('StopClock', () => {
  it('accumulates only while running', () => {
    const f = fake()
    const c = new StopClock(f.now)
    f.advance(500)
    expect(c.elapsed()).toBe(0)
    c.start()
    f.advance(300)
    c.pause()
    f.advance(1000)
    expect(c.elapsed()).toBe(300)
    c.start()
    f.advance(200)
    expect(c.elapsed()).toBe(500)
    c.reset()
    expect(c.elapsed()).toBe(0)
    expect(c.running).toBe(false)
  })
})

describe('TimerClock', () => {
  it('counts down and clamps at zero', () => {
    const f = fake()
    const c = new TimerClock(f.now, 'down', 10_000)
    c.start()
    f.advance(4000)
    expect(c.value()).toBe(6000)
    f.advance(60_000)
    expect(c.value()).toBe(0)
    expect(c.finished).toBe(true)
  })
  it('counts up from a base and pauses', () => {
    const f = fake()
    const c = new TimerClock(f.now, 'up', 45 * 60_000)
    c.start()
    f.advance(90_000)
    c.pause()
    f.advance(5000)
    expect(c.value()).toBe(45 * 60_000 + 90_000)
    c.reset()
    expect(c.value()).toBe(45 * 60_000)
  })
})
