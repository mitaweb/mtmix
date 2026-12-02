import { describe, expect, it } from 'vitest'
import { STRIP_HEIGHT_MIN, STRIP_ZOOM_MAX, STRIP_ZOOM_MIN, clampStripHeight, nextStripZoom, parseStripZoom } from './stripZoom'

describe('nextStripZoom', () => {
  it('lăn lên (deltaY < 0) phóng to 10%, lăn xuống thu nhỏ 10%', () => {
    expect(nextStripZoom(1, -100)).toBe(1.1)
    expect(nextStripZoom(1, 100)).toBe(0.9)
  })

  it('giữ trong khoảng cho phép', () => {
    expect(nextStripZoom(STRIP_ZOOM_MAX, -100)).toBe(STRIP_ZOOM_MAX)
    expect(nextStripZoom(STRIP_ZOOM_MIN, 100)).toBe(STRIP_ZOOM_MIN)
  })

  it('không bị sai số dấu phẩy động sau nhiều nấc', () => {
    let z = 1
    for (let i = 0; i < 3; i++) z = nextStripZoom(z, 100)
    expect(z).toBe(0.7)
  })

  it('phóng to không vượt mức "vừa khung" do giao diện tính ra', () => {
    expect(nextStripZoom(1.1, -100, 1.1)).toBe(1.1)
    expect(nextStripZoom(1, -100, 1.04)).toBe(1)
    // vẫn thu nhỏ được bình thường
    expect(nextStripZoom(1.1, 100, 1.1)).toBe(1)
  })

  it('deltaY = 0 (lăn ngang) không đổi', () => {
    expect(nextStripZoom(1.2, 0)).toBe(1.2)
  })
})

describe('parseStripZoom', () => {
  it('đọc giá trị đã lưu, sai thì về 100%', () => {
    expect(parseStripZoom('0.8')).toBe(0.8)
    expect(parseStripZoom(null)).toBe(1)
    expect(parseStripZoom('abc')).toBe(1)
    expect(parseStripZoom('9')).toBe(STRIP_ZOOM_MAX)
  })
})

describe('clampStripHeight', () => {
  it('giữ trong khoảng 200 px tới 70% cửa sổ', () => {
    expect(clampStripHeight(100, 900)).toBe(STRIP_HEIGHT_MIN)
    expect(clampStripHeight(400, 900)).toBe(400)
    expect(clampStripHeight(800, 900)).toBe(630)
  })
  it('cửa sổ quá thấp vẫn giữ tối thiểu', () => {
    expect(clampStripHeight(500, 250)).toBe(STRIP_HEIGHT_MIN)
  })
})
