import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchDisplays } from './displayWatcher'

describe('watchDisplays', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('gộp nhiều sự kiện liên tiếp thành một lần gửi sau 500 ms', () => {
    const screen = new EventEmitter()
    const send = vi.fn()
    watchDisplays(screen, send, 500)
    screen.emit('display-added')
    vi.advanceTimersByTime(200)
    screen.emit('display-metrics-changed')
    vi.advanceTimersByTime(499)
    expect(send).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('display-removed gửi ngay (để đóng output trước khi nó che màn chính) rồi gửi lại khi yên', () => {
    const screen = new EventEmitter()
    const send = vi.fn()
    watchDisplays(screen, send, 500)
    screen.emit('display-removed')
    expect(send).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(500)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('hàm huỷ gỡ listener và huỷ hẹn giờ', () => {
    const screen = new EventEmitter()
    const send = vi.fn()
    const stop = watchDisplays(screen, send, 500)
    screen.emit('display-added')
    stop()
    vi.advanceTimersByTime(1000)
    expect(send).not.toHaveBeenCalled()
    expect(screen.listenerCount('display-added')).toBe(0)
  })
})
