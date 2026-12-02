import { describe, expect, it, vi } from 'vitest'
import { FrameListeners } from './frameListeners'

describe('FrameListeners', () => {
  it('calls every subscriber on emit and stops after unsubscribe', () => {
    const l = new FrameListeners()
    const a = vi.fn()
    const b = vi.fn()
    const offA = l.add(a)
    l.add(b)
    l.emit()
    offA()
    l.emit()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
  })
  it('a throwing subscriber does not block the others', () => {
    const l = new FrameListeners()
    const ok = vi.fn()
    l.add(() => {
      throw new Error('x')
    })
    l.add(ok)
    l.emit()
    expect(ok).toHaveBeenCalledTimes(1)
  })
  it('allows unsubscribing from inside a callback', () => {
    const l = new FrameListeners()
    const second = vi.fn()
    const off = l.add(() => off())
    l.add(second)
    l.emit()
    l.emit()
    expect(second).toHaveBeenCalledTimes(2)
    expect(l.size).toBe(1)
  })
})
