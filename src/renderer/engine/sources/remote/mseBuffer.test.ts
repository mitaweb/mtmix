import { describe, expect, it } from 'vitest'
import { detectTracks, MSE_CODECS, planBuffer } from './mseBuffer'

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0))
const box = (type: string, payload: number[] = []): number[] => {
  const size = 8 + payload.length
  return [(size >>> 24) & 255, (size >>> 16) & 255, (size >>> 8) & 255, size & 255, ...ascii(type), ...payload]
}
const hdlr = (handler: string): number[] => box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...ascii(handler), 0, 0, 0, 0])

describe('detectTracks', () => {
  it('đọc hdlr vide/soun trong moov', () => {
    const moov = box('moov', [...box('trak', box('mdia', hdlr('vide'))), ...box('trak', box('mdia', hdlr('soun')))])
    expect(detectTracks(new Uint8Array([...box('ftyp', [1, 2, 3, 4]), ...moov]))).toEqual({ video: true, audio: true })
  })
  it('chỉ video', () => {
    const moov = box('moov', box('trak', box('mdia', hdlr('vide'))))
    expect(detectTracks(new Uint8Array(moov))).toEqual({ video: true, audio: false })
  })
  it('chưa có moov → null', () => {
    expect(detectTracks(new Uint8Array(box('ftyp', [0, 0, 0, 0])))).toBeNull()
  })
})

describe('MSE_CODECS', () => {
  it('chuỗi MIME theo track', () => {
    expect(MSE_CODECS(true, true)).toBe('video/mp4; codecs="avc1.42E028, mp4a.40.2"')
    expect(MSE_CODECS(true, false)).toBe('video/mp4; codecs="avc1.42E028"')
  })
})

describe('planBuffer', () => {
  const p = (cur: number, ranges: Array<[number, number]>) => planBuffer({ currentTime: cur, buffered: ranges })
  it('chưa có dữ liệu → không làm gì', () => {
    expect(p(0, [])).toEqual({ removeBefore: null, seekTo: null, playbackRate: 1 })
  })
  it('độ trễ nhỏ → giữ nguyên', () => {
    expect(p(10, [[5, 10.3]])).toEqual({ removeBefore: null, seekTo: null, playbackRate: 1 })
  })
  it('trễ vừa → tăng tốc nhẹ', () => {
    expect(p(10, [[9, 10.8]]).playbackRate).toBeCloseTo(1.1)
    expect(p(10, [[9, 10.8]]).seekTo).toBeNull()
  })
  it('trễ quá ngưỡng → tua tới gần mép trực tiếp', () => {
    const r = p(10, [[9, 13]])
    expect(r.seekTo).toBeCloseTo(12.7)
    expect(r.playbackRate).toBe(1)
  })
  it('phát ở sau mép dữ liệu cuối (cạn buffer) → rate 1, không seek', () => {
    expect(p(14, [[9, 13]])).toMatchObject({ seekTo: null, playbackRate: 1 })
  })
  it('currentTime nằm trước đoạn buffer đầu (do trim) → nhảy vào đầu đoạn', () => {
    expect(p(2, [[5, 5.5]]).seekTo).toBeCloseTo(5.0)
  })
  it('cắt phần đã phát cũ hơn 3s', () => {
    expect(p(20, [[5, 20.2]]).removeBefore).toBeCloseTo(17)
  })
  it('không cắt khi phần phát lùi < 3s', () => {
    expect(p(20, [[18, 20.2]]).removeBefore).toBeNull()
  })
  it('có khe hở: tính trên đoạn chứa currentTime, đoạn cũ bị cắt', () => {
    const r = p(10, [[0, 4], [9.9, 10.2]])
    expect(r.seekTo).toBeNull()
    expect(r.removeBefore).toBeCloseTo(7)
  })
})
