import { describe, expect, it } from 'vitest'
import { ARM_TTL_MS, PendingCapture } from './browserAudio'

describe('PendingCapture', () => {
  it('trả id đã arm đúng một lần', () => {
    const p = new PendingCapture(() => 0)
    p.arm('a')
    expect(p.take()).toBe('a')
    expect(p.take()).toBeNull()
  })
  it('từ chối khi chưa arm', () => {
    expect(new PendingCapture(() => 0).take()).toBeNull()
  })
  it('hết hạn sau ARM_TTL_MS', () => {
    let t = 0
    const p = new PendingCapture(() => t)
    p.arm('a')
    t = ARM_TTL_MS + 1
    expect(p.take()).toBeNull()
  })
  it('arm sau ghi đè arm trước', () => {
    const p = new PendingCapture(() => 0)
    p.arm('a')
    p.arm('b')
    expect(p.take()).toBe('b')
  })
  it('cancel chỉ huỷ đúng id', () => {
    const p = new PendingCapture(() => 0)
    p.arm('a')
    p.cancel('b')
    expect(p.take()).toBe('a')
    p.arm('a')
    p.cancel('a')
    expect(p.take()).toBeNull()
  })
})
