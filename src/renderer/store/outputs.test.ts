import { describe, expect, it } from 'vitest'
import { formatBitrate, formatElapsed, isOutputActive, outputLabel, outputTone } from './outputs'

describe('formatElapsed', () => {
  it('formats mm:ss and h:mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(999)).toBe('00:00')
    expect(formatElapsed(65_000)).toBe('01:05')
    expect(formatElapsed(3_599_000)).toBe('59:59')
    expect(formatElapsed(3_665_000)).toBe('1:01:05')
  })
  it('clamps negatives (clock skew)', () => {
    expect(formatElapsed(-5000)).toBe('00:00')
  })
})

describe('status mapping', () => {
  it('maps statuses to tones and labels', () => {
    expect(outputTone('starting')).toBe('connecting')
    expect(outputTone('live')).toBe('live')
    expect(outputTone('idle')).toBe('idle')
    expect(outputLabel('record', 'live')).toBe('REC')
    expect(outputLabel('stream', 'live')).toBe('LIVE')
    expect(outputLabel('stream', 'starting')).toBe('Đang kết nối')
    expect(outputLabel('stream', 'error')).toBe('Lỗi stream')
  })
  it('treats starting and live as active', () => {
    expect(isOutputActive('starting')).toBe(true)
    expect(isOutputActive('live')).toBe(true)
    expect(isOutputActive('stopping')).toBe(false)
    expect(isOutputActive('error')).toBe(false)
  })
})

describe('formatBitrate', () => {
  it('handles undefined, kbps and Mbps', () => {
    expect(formatBitrate(undefined)).toBe('—')
    expect(formatBitrate(850.4)).toBe('850 kbps')
    expect(formatBitrate(2500)).toBe('2.5 Mbps')
  })
})
