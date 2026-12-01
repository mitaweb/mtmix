import { describe, expect, it } from 'vitest'
import { clampSlide, crossfadeProgress, jumpSlide, nextSlide, prevSlide } from './slides'

describe('điều hướng slide', () => {
  it('clampSlide đưa về [0, count-1]', () => {
    expect(clampSlide(-3, 5)).toBe(0)
    expect(clampSlide(9, 5)).toBe(4)
    expect(clampSlide(2, 5)).toBe(2)
    expect(clampSlide(2.7, 5)).toBe(2)
    expect(clampSlide(3, 0)).toBe(0)
    expect(clampSlide(Number.NaN, 5)).toBe(0)
  })
  it('next/prev dừng ở hai đầu', () => {
    expect(nextSlide(0, 3)).toBe(1)
    expect(nextSlide(2, 3)).toBe(2)
    expect(prevSlide(1, 3)).toBe(0)
    expect(prevSlide(0, 3)).toBe(0)
  })
  it('jumpSlide nhận số hiển thị (1-based) và kẹp biên', () => {
    expect(jumpSlide(1, 10)).toBe(0)
    expect(jumpSlide(10, 10)).toBe(9)
    expect(jumpSlide(99, 10)).toBe(9)
    expect(jumpSlide(0, 10)).toBe(0)
  })
})

describe('crossfadeProgress', () => {
  it('0→1 tuyến tính theo thời gian', () => {
    expect(crossfadeProgress(0, 400)).toBe(0)
    expect(crossfadeProgress(200, 400)).toBeCloseTo(0.5)
    expect(crossfadeProgress(400, 400)).toBe(1)
    expect(crossfadeProgress(999, 400)).toBe(1)
  })
  it('duration 0 → cắt thẳng', () => {
    expect(crossfadeProgress(0, 0)).toBe(1)
  })
  it('thời gian âm → 0', () => expect(crossfadeProgress(-5, 400)).toBe(0))
})
