import { describe, expect, it } from 'vitest'
import { BIG_DRAW_MIN_WIDTH, IDLE_FPS, isBigDraw, LEVEL_HOLD_MS, PaintRateController, paintFpsFor, THUMB_FPS } from './paintRate'

describe('paintFpsFor', () => {
  it('full = fps cấu hình', () => expect(paintFpsFor('full', 30)).toBe(30))
  it('thumb bị chặn trên bởi THUMB_FPS và fps cấu hình', () => {
    expect(paintFpsFor('thumb', 30)).toBe(THUMB_FPS)
    expect(paintFpsFor('thumb', 2)).toBe(2)
  })
  it('idle = IDLE_FPS', () => expect(paintFpsFor('idle', 60)).toBe(IDLE_FPS))
  it('fps lạ được kẹp về ≥ 1', () => expect(paintFpsFor('full', 0)).toBe(1))
})

describe('isBigDraw', () => {
  it('phân biệt thumbnail với Program/Preview', () => {
    expect(isBigDraw(192)).toBe(false)
    expect(isBigDraw(BIG_DRAW_MIN_WIDTH)).toBe(true)
    expect(isBigDraw(1280)).toBe(true)
  })
})

describe('PaintRateController', () => {
  it('nâng lên full ngay khi có lần vẽ lớn', () => {
    const c = new PaintRateController('idle')
    expect(c.onDraw(1000, true)).toBe('full')
    expect(c.current).toBe('full')
  })
  it('chỉ vẽ thumbnail → thumb', () => {
    const c = new PaintRateController('idle')
    expect(c.onDraw(1000, false)).toBe('thumb')
  })
  it('không báo lại khi mức không đổi', () => {
    const c = new PaintRateController('full')
    expect(c.onDraw(1000, true)).toBeNull()
    expect(c.tick(1100)).toBeNull()
  })
  it('hạ full → thumb → idle theo thời gian giữ', () => {
    const c = new PaintRateController('idle')
    c.onDraw(0, true)
    c.onDraw(500, false)
    expect(c.tick(LEVEL_HOLD_MS)).toBeNull() // vẫn còn trong cửa sổ "lớn"
    expect(c.tick(LEVEL_HOLD_MS + 1)).toBe('thumb') // hết lần vẽ lớn, thumbnail còn mới
    expect(c.tick(500 + LEVEL_HOLD_MS + 1)).toBe('idle')
  })
  it('thumbnail vẽ liên tục giữ ở thumb, không tụt idle', () => {
    const c = new PaintRateController('idle')
    c.onDraw(0, false)
    for (let t = 33; t < 5000; t += 33) expect(c.onDraw(t, false)).toBeNull()
    expect(c.current).toBe('thumb')
  })
  it('vẽ lớn trở lại sau khi idle nâng ngay lên full', () => {
    const c = new PaintRateController('idle')
    c.onDraw(0, true)
    c.tick(10_000)
    expect(c.current).toBe('idle')
    expect(c.onDraw(10_010, true)).toBe('full')
  })
})

describe('PaintRateController.reset', () => {
  it('đặt lại mức và xoá lịch sử vẽ', () => {
    const c = new PaintRateController('full')
    c.onDraw(0, true)
    c.reset('full')
    expect(c.tick(1)).toBe('idle') // không còn "lần vẽ lớn" nào gần đây
    c.reset('full')
    expect(c.current).toBe('full')
  })
})
