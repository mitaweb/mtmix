import { describe, expect, it } from 'vitest'
import { SETTLE_MS, StillDetector, videoRevision } from './stillness'

describe('StillDetector', () => {
  it('chỉ coi là đứng yên khi chữ ký giữ nguyên đủ lâu', () => {
    const d = new StillDetector()
    expect(d.update('a', 0)).toBe(false)
    expect(d.update('a', SETTLE_MS - 1)).toBe(false)
    expect(d.update('a', SETTLE_MS)).toBe(true)
  })
  it('chữ ký đổi thì hết đứng yên ngay ở khung đó', () => {
    const d = new StillDetector()
    d.update('a', 0)
    expect(d.update('a', 5000)).toBe(true)
    expect(d.update('b', 5016)).toBe(false)
    expect(d.update('b', 5016 + SETTLE_MS)).toBe(true)
  })
  it('null (nguồn luôn chuyển động / không biết) thì không bao giờ đứng yên', () => {
    const d = new StillDetector()
    d.update(null, 0)
    expect(d.update(null, 99999)).toBe(false)
    expect(d.update('a', 100000)).toBe(false)
  })
})

describe('videoRevision', () => {
  const v = (total: number, over: object = {}) => ({ currentTime: 1, paused: true, seeking: false, readyState: 4, getVideoPlaybackQuality: () => ({ totalVideoFrames: total }), ...over })
  it('đổi khi có khung mới', () => {
    expect(videoRevision(v(10))).toBe(videoRevision(v(10)))
    expect(videoRevision(v(10))).not.toBe(videoRevision(v(11)))
  })
  it('đang dừng mà tua thì đổi', () => {
    expect(videoRevision(v(10))).not.toBe(videoRevision(v(10, { currentTime: 2 })))
  })
  it('chưa đếm được khung hoặc đang tua: không kết luận', () => {
    expect(videoRevision(v(0))).toBeNull()
    expect(videoRevision(v(5, { seeking: true }))).toBeNull()
    expect(videoRevision(v(5, { getVideoPlaybackQuality: undefined }))).toBeNull()
  })
})
