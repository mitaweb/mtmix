import { describe, expect, it } from 'vitest'
import { makeOrder, PlaylistCursor } from './playlist'

const seq = (vals: number[]) => {
  let i = 0
  return () => vals[i++ % vals.length]
}

describe('makeOrder', () => {
  it('is identity without shuffle', () => {
    expect(makeOrder(4, false)).toEqual([0, 1, 2, 3])
  })
  it('is a permutation with shuffle and honours first', () => {
    const o = makeOrder(6, true, seq([0.9, 0.1, 0.5, 0.3, 0.7]), 3)
    expect(o[0]).toBe(3)
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5])
  })
})

describe('PlaylistCursor', () => {
  it('walks forward and stops at the end without loop', () => {
    const c = new PlaylistCursor(3, { loop: false, shuffle: false })
    expect(c.current).toBe(0)
    expect(c.next()).toBe(1)
    expect(c.next()).toBe(2)
    expect(c.next()).toBeNull()
    expect(c.current).toBe(2)
  })
  it('wraps with loop in both directions', () => {
    const c = new PlaylistCursor(3, { loop: true, shuffle: false })
    c.next()
    c.next()
    expect(c.next()).toBe(0)
    expect(c.prev()).toBe(2)
  })
  it('prev stops at the start without loop', () => {
    const c = new PlaylistCursor(3, { loop: false, shuffle: false })
    expect(c.prev()).toBeNull()
    expect(c.current).toBe(0)
  })
  it('jump moves to the item and rejects bad indices', () => {
    const c = new PlaylistCursor(5, { loop: false, shuffle: false })
    expect(c.jump(3)).toBe(true)
    expect(c.current).toBe(3)
    expect(c.jump(9)).toBe(false)
    expect(c.current).toBe(3)
  })
  it('shuffle visits every item once per pass, starting at the chosen one', () => {
    const c = new PlaylistCursor(5, { loop: false, shuffle: true, rng: seq([0.2, 0.8, 0.5, 0.1]) }, 2)
    const seen = [c.current]
    for (let n = c.next(); n !== null; n = c.next()) seen.push(n)
    expect(seen[0]).toBe(2)
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4])
  })
  it('does not repeat the last item first when reshuffling on loop wrap', () => {
    const c = new PlaylistCursor(2, { loop: true, shuffle: true, rng: () => 0.99 })
    const first = c.current
    const second = c.next()
    expect(second).not.toBe(first)
    expect(c.next()).not.toBe(second)
  })
  it('handles an empty list', () => {
    const c = new PlaylistCursor(0, { loop: true, shuffle: true })
    expect(c.current).toBe(-1)
    expect(c.next()).toBeNull()
    expect(c.prev()).toBeNull()
  })
  it('setLength keeps the current item when valid', () => {
    const c = new PlaylistCursor(3, { loop: false, shuffle: false }, 1)
    c.setLength(5)
    expect(c.current).toBe(1)
    c.setLength(1)
    expect(c.current).toBe(0)
  })
  it('setOptions shuffle toggles keep the current item', () => {
    const c = new PlaylistCursor(4, { loop: false, shuffle: false }, 2)
    c.setOptions({ shuffle: true })
    expect(c.current).toBe(2)
  })
})
