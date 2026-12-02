import { describe, expect, it } from 'vitest'
import {
  canNext,
  canPrev,
  encodeCommand,
  isShowActive,
  liveErrorMessage,
  parseLiveLine,
  pickPptTarget,
  planKeyAction,
  routePptKey,
  slideCounter,
  type PptLiveState
} from './pptLive'

const st = (p: Partial<PptLiveState> = {}): PptLiveState => ({
  id: 'p',
  state: 'running',
  slide: 2,
  count: 5,
  clickIndex: 0,
  clickCount: 0,
  title: '',
  hwnd: 0,
  ...p
})

describe('parseLiveLine', () => {
  it('đọc dòng state và gắn id', () => {
    const m = parseLiveLine('{"event":"state","state":"running","slide":3,"count":12,"clickIndex":1,"clickCount":2,"title":"T","hwnd":4660}', 'a')
    expect(m).toEqual({ kind: 'state', state: { id: 'a', state: 'running', slide: 3, count: 12, clickIndex: 1, clickCount: 2, title: 'T', hwnd: 4660 } })
  })
  it('đọc ack (script đã xong một lệnh điều hướng)', () => {
    expect(parseLiveLine('{"event":"ack"}', 'a')).toEqual({ kind: 'ack' })
  })
  it('đọc ghi chú và outline', () => {
    expect(parseLiveLine('{"event":"state","state":"running","slide":1,"notes":"Xin chao"}', 'a')).toMatchObject({ kind: 'state', state: { notes: 'Xin chao' } })
    expect(parseLiveLine('{"event":"outline","titles":["A","",3]}', 'a')).toEqual({ kind: 'outline', titles: ['A', '', '3'] })
  })
  it('đọc dòng error', () => {
    expect(parseLiveLine('{"event":"error","code":"no-ppt","message":"x"}', 'a')).toEqual({ kind: 'error', code: 'no-ppt', message: 'x' })
  })
  it('bỏ qua dòng rác, JSON hỏng, trạng thái lạ', () => {
    expect(parseLiveLine('', 'a')).toBeNull()
    expect(parseLiveLine('WARNING: something', 'a')).toBeNull()
    expect(parseLiveLine('{broken', 'a')).toBeNull()
    expect(parseLiveLine('{"event":"state","state":"weird"}', 'a')).toBeNull()
    expect(parseLiveLine('{"event":"other"}', 'a')).toBeNull()
  })
  it('chịu được số thiếu/âm/NaN', () => {
    const m = parseLiveLine('{"event":"state","state":"idle","slide":-4,"count":"x"}', 'a')
    expect(m).toMatchObject({ kind: 'state', state: { slide: 0, count: 0, clickIndex: 0, hwnd: 0, title: '' } })
  })
})

describe('encodeCommand', () => {
  it('mã hoá một dòng JSON', () => {
    expect(encodeCommand({ cmd: 'next' })).toBe('{"cmd":"next"}\n')
    expect(encodeCommand({ cmd: 'goto', n: 4 })).toBe('{"cmd":"goto","n":4}\n')
  })
  it('kẹp số slide về số nguyên >= 1, từ chối lệnh lạ', () => {
    expect(encodeCommand({ cmd: 'goto', n: 0 })).toBe('{"cmd":"goto","n":1}\n')
    expect(encodeCommand({ cmd: 'goto', n: 3.9 })).toBe('{"cmd":"goto","n":3}\n')
    expect(encodeCommand({ cmd: 'start', slide: -2 })).toBe('{"cmd":"start","slide":1}\n')
    expect(encodeCommand({ cmd: 'start' })).toBe('{"cmd":"start","slide":1}\n')
    expect(encodeCommand({ cmd: 'rm -rf' } as never)).toBeNull()
  })
})

describe('điều hướng', () => {
  it('isShowActive', () => {
    for (const s of ['running', 'paused', 'black', 'white', 'done'] as const) expect(isShowActive(st({ state: s }))).toBe(true)
    for (const s of ['idle', 'opening', 'ended', 'error'] as const) expect(isShowActive(st({ state: s }))).toBe(false)
    expect(isShowActive(undefined)).toBe(false)
  })
  it('canNext: còn animation thì vẫn tiến được ở slide cuối', () => {
    expect(canNext(st())).toBe(true)
    expect(canNext(st({ slide: 5, clickIndex: 0, clickCount: 0 }))).toBe(false)
    expect(canNext(st({ slide: 5, clickIndex: 0, clickCount: 2 }))).toBe(true)
    expect(canNext(st({ slide: 5, clickIndex: 2, clickCount: 2 }))).toBe(false)
    expect(canNext(st({ state: 'ended' }))).toBe(false)
  })
  it('canPrev', () => {
    expect(canPrev(st({ slide: 1, clickIndex: 0 }))).toBe(false)
    expect(canPrev(st({ slide: 1, clickIndex: 1, clickCount: 2 }))).toBe(true)
    expect(canPrev(st({ slide: 2 }))).toBe(true)
    expect(canPrev(undefined)).toBe(false)
  })
  it('slideCounter', () => {
    expect(slideCounter(st({ slide: 3, count: 12 }))).toBe('3 / 12')
    expect(slideCounter(st({ state: 'idle', slide: 0, count: 12 }))).toBe('– / 12')
    expect(slideCounter(undefined)).toBe('– / –')
    expect(slideCounter(undefined, 7)).toBe('– / 7')
  })
})

describe('phím như clicker', () => {
  const k = (key: string, o: object = {}) => routePptKey({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...o })
  it('PageDown/→ là next, PageUp/← là previous, B là black', () => {
    expect(k('PageDown')).toBe('next')
    expect(k('ArrowRight')).toBe('next')
    expect(k('PageUp')).toBe('previous')
    expect(k('ArrowLeft')).toBe('previous')
    expect(k('b')).toBe('black')
    expect(k('B')).toBe('black')
  })
  it('không chiếm Space/Enter/số và phím có modifier', () => {
    expect(k(' ')).toBeNull()
    expect(k('Enter')).toBeNull()
    expect(k('1')).toBeNull()
    expect(k('PageDown', { ctrlKey: true })).toBeNull()
    expect(k('b', { altKey: true })).toBeNull()
  })
  it('planKeyAction: B bật/tắt màn đen', () => {
    expect(planKeyAction('next', st())).toEqual({ cmd: 'next' })
    expect(planKeyAction('previous', st())).toEqual({ cmd: 'previous' })
    expect(planKeyAction('black', st())).toEqual({ cmd: 'black' })
    expect(planKeyAction('black', st({ state: 'black' }))).toEqual({ cmd: 'resume' })
  })
  it('next/previous khi đang màn đen thì thoát màn đen trước', () => {
    expect(planKeyAction('next', st({ state: 'black' }))).toEqual({ cmd: 'resume' })
  })
})

describe('pickPptTarget', () => {
  const inputs = [
    { id: 'a', kind: 'powerpoint', mode: 'live' },
    { id: 'b', kind: 'powerpoint', mode: 'live' },
    { id: 'c', kind: 'powerpoint', mode: 'static' },
    { id: 'd', kind: 'color' }
  ]
  const states: Record<string, PptLiveState> = { a: st({ id: 'a' }), b: st({ id: 'b' }) }
  const of = (id: string): PptLiveState | undefined => states[id]
  it('ưu tiên Program đang chiếu', () => {
    expect(pickPptTarget(inputs, 'a', 'b', of)).toBe('a')
  })
  it('Program không phải PowerPoint live thì dùng Preview', () => {
    expect(pickPptTarget(inputs, 'd', 'b', of)).toBe('b')
    expect(pickPptTarget(inputs, 'c', 'b', of)).toBe('b')
  })
  it('Program chưa trình chiếu thì dùng Preview', () => {
    states.a = st({ id: 'a', state: 'idle' })
    expect(pickPptTarget(inputs, 'a', 'b', of)).toBe('b')
    states.a = st({ id: 'a' })
  })
  it('không có đích thì null', () => {
    expect(pickPptTarget(inputs, 'd', 'c', of)).toBeNull()
    expect(pickPptTarget(inputs, null, null, of)).toBeNull()
  })
})

describe('liveErrorMessage', () => {
  it('dịch mã lỗi sang tiếng Việt', () => {
    expect(liveErrorMessage('no-ppt', '')).toMatch(/chưa cài Microsoft PowerPoint/)
    expect(liveErrorMessage('protected', '')).toMatch(/Protected View/)
    expect(liveErrorMessage('not-found', '')).toMatch(/Không tìm thấy/)
    expect(liveErrorMessage('open-failed', 'password required')).toMatch(/mật khẩu/)
    expect(liveErrorMessage('open-failed', 'being used by another process')).toMatch(/khoá/)
    expect(liveErrorMessage('x', 'boom')).toMatch(/boom/)
  })
})
