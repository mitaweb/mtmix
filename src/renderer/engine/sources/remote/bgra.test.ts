import { describe, expect, it } from 'vitest'
import { bgraToRgbaInPlace } from './bgra'

describe('bgraToRgbaInPlace', () => {
  it('đổi chỗ kênh B và R, giữ G và A', () => {
    const px = new Uint8ClampedArray([10, 20, 30, 255, 1, 2, 3, 4])
    bgraToRgbaInPlace(px)
    expect(Array.from(px)).toEqual([30, 20, 10, 255, 3, 2, 1, 4])
  })
  it('un-premultiply khi được yêu cầu', () => {
    // BGRA premultiplied: B=50,G=25,R=100,A=128 → RGB ≈ (199, 50, 99)
    const px = new Uint8ClampedArray([50, 25, 100, 128])
    bgraToRgbaInPlace(px, true)
    expect(px[0]).toBeCloseTo(199, -1)
    expect(px[1]).toBeCloseTo(50, -1)
    expect(px[2]).toBeCloseTo(99, -1)
    expect(px[3]).toBe(128)
  })
  it('alpha 0 → pixel đen trong suốt, alpha 255 không đổi giá trị khi un-premultiply', () => {
    const px = new Uint8ClampedArray([9, 9, 9, 0, 40, 50, 60, 255])
    bgraToRgbaInPlace(px, true)
    expect(Array.from(px)).toEqual([0, 0, 0, 0, 60, 50, 40, 255])
  })
})
