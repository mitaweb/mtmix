import { describe, expect, it } from 'vitest'
import type { DisplayInfo } from '@shared/types'
import { autoOutputMessage, decideAutoOutput, type AutoOutputInput } from './autoOutput'

const d = (id: number, primary: boolean, w = 1280, h = 720): DisplayInfo => ({
  id,
  label: String(id),
  primary,
  bounds: { x: primary ? 0 : 1920, y: 0, width: w, height: h }
})
const P = d(1, true, 1920, 1080)
const S = d(2, false)

const base: AutoOutputInput = { enabled: true, prev: [P], next: [P, S], isOpen: false, openDisplayId: null, userClosed: false }
const run = (o: Partial<AutoOutputInput>) => decideAutoOutput({ ...base, ...o })

describe('decideAutoOutput', () => {
  it('màn 2 vừa được cắm: mở output trên màn đó', () => {
    expect(run({})).toEqual({ action: { kind: 'open', displayId: 2 }, userClosed: false })
  })
  it('khởi động app khi đã có màn 2 (prev = null): mở', () => {
    expect(run({ prev: null }).action).toEqual({ kind: 'open', displayId: 2 })
  })
  it('tắt cài đặt: không làm gì, kể cả khi rút màn đang chiếu', () => {
    expect(run({ enabled: false }).action).toEqual({ kind: 'none' })
    expect(run({ enabled: false, prev: [P, S], next: [P], isOpen: true, openDisplayId: 2 }).action).toEqual({ kind: 'none' })
  })
  it('người dùng đã tự đóng: không mở lại khi chỉ có sự kiện màn hình khác', () => {
    const r = run({ prev: [P, S], next: [P, S], userClosed: true })
    expect(r).toEqual({ action: { kind: 'none' }, userClosed: true })
  })
  it('người dùng đã tự đóng nhưng màn 2 được cắm lại (mới): mở và xoá cờ', () => {
    expect(run({ prev: [P], next: [P, S], userClosed: true })).toEqual({ action: { kind: 'open', displayId: 2 }, userClosed: false })
  })
  it('rút màn 2 xoá cờ "người dùng đã đóng"', () => {
    expect(run({ prev: [P, S], next: [P], userClosed: true })).toEqual({ action: { kind: 'none' }, userClosed: false })
  })
  it('rút màn đang chiếu: đóng output', () => {
    expect(run({ prev: [P, S], next: [P], isOpen: true, openDisplayId: 2 }).action).toEqual({ kind: 'close' })
  })
  it('rút màn đang chiếu nhưng còn màn phụ khác: chuyển sang màn đó', () => {
    const S3 = d(3, false)
    expect(run({ prev: [P, S, S3], next: [P, S3], isOpen: true, openDisplayId: 2 }).action).toEqual({ kind: 'move', displayId: 3 })
  })
  it('đổi độ phân giải / vị trí màn đang chiếu: chuyển lại cho khớp', () => {
    const S2 = d(2, false, 1920, 1080)
    expect(run({ prev: [P, S], next: [P, S2], isOpen: true, openDisplayId: 2 }).action).toEqual({ kind: 'move', displayId: 2 })
  })
  it('output đang mở và không đổi gì: không làm gì', () => {
    expect(run({ prev: [P, S], next: [P, S], isOpen: true, openDisplayId: 2 }).action).toEqual({ kind: 'none' })
  })
  it('output mở thủ công trên màn chính: không đụng tới khi cắm thêm màn 2', () => {
    expect(run({ isOpen: true, openDisplayId: 1 }).action).toEqual({ kind: 'none' })
  })
  it('chỉ có một màn hình: không làm gì', () => {
    expect(run({ prev: [P], next: [P] }).action).toEqual({ kind: 'none' })
  })
  it('nhiều màn phụ: ưu tiên màn mới cắm', () => {
    const S3 = d(3, false)
    expect(run({ prev: [P, S], next: [P, S, S3] }).action).toEqual({ kind: 'open', displayId: 3 })
  })
})

describe('autoOutputMessage', () => {
  it('thông báo thanh trạng thái', () => {
    expect(autoOutputMessage({ kind: 'open', displayId: 2 }, S)).toBe('Đã xuất Output ra màn hình 2 (1280×720)')
    expect(autoOutputMessage({ kind: 'move', displayId: 2 }, S)).toBe('Đã cập nhật Output theo màn hình 2 (1280×720)')
    expect(autoOutputMessage({ kind: 'close' }, undefined)).toBe('Màn hình 2 đã ngắt: đã đóng Output')
    expect(autoOutputMessage({ kind: 'none' }, undefined)).toBeNull()
  })
})
