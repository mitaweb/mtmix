import { describe, expect, it } from 'vitest'
import { describeCaptureError, retryDelayMs } from './audioCapture'

describe('retryDelayMs', () => {
  it('tăng gấp đôi và chặn ở 8s', () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([1000, 2000, 4000, 8000, 8000, 8000])
  })
  it('chịu được giá trị không hợp lệ', () => {
    expect(retryDelayMs(0)).toBe(1000)
  })
})

describe('describeCaptureError', () => {
  it('trả thông báo tiếng Việt', () => {
    expect(describeCaptureError('NotAllowedError')).toContain('từ chối')
    expect(describeCaptureError('AbortError')).toContain('chưa sẵn sàng')
    expect(describeCaptureError(undefined)).toMatch(/^Không lấy được/)
  })
})
