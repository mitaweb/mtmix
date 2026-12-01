import { describe, expect, it } from 'vitest'
import { nextAttempt, reconnectDelayMs } from './reconnect'

describe('reconnectDelayMs', () => {
  it('lịch backoff 0.5s, 1s, 2s, 4s, 8s rồi giữ 10s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map((a) => reconnectDelayMs(a))).toEqual([500, 1000, 2000, 4000, 8000, 10000, 10000, 10000])
  })
  it('nhận tham số tuỳ chỉnh', () => {
    expect(reconnectDelayMs(2, { baseMs: 100, maxMs: 300 })).toBe(300)
  })
  it('attempt âm hoặc không hợp lệ coi như 0', () => {
    expect(reconnectDelayMs(-3)).toBe(500)
    expect(reconnectDelayMs(Number.NaN)).toBe(500)
  })
})

describe('nextAttempt', () => {
  it('chạy ổn định đủ lâu thì reset về 0', () => {
    expect(nextAttempt(4, 15_000)).toBe(0)
  })
  it('chết sớm thì tăng bậc', () => {
    expect(nextAttempt(2, 1_000)).toBe(3)
    expect(nextAttempt(0, 0)).toBe(1)
  })
  it('có ngưỡng ổn định tuỳ chỉnh', () => {
    expect(nextAttempt(3, 2_000, 1_500)).toBe(0)
  })
})
