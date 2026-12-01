import { describe, expect, it } from 'vitest'
import { decideFrame, FrameMailbox, rectArea, unionRect, type FramePolicyState } from './frameDrop'

const frame = { w: 1920, h: 1080 }
const st = (p: Partial<FramePolicyState> = {}): FramePolicyState => ({ inFlight: 0, maxInFlight: 2, lastSentAt: 0, minIntervalMs: 33, pending: null, ...p })

describe('unionRect', () => {
  it('hợp hai vùng', () => {
    expect(unionRect({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 })).toEqual({ x: 0, y: 0, w: 30, h: 15 })
  })
  it('null là phần tử đơn vị', () => {
    expect(unionRect(null, { x: 1, y: 2, w: 3, h: 4 })).toEqual({ x: 1, y: 2, w: 3, h: 4 })
  })
  it('rectArea', () => expect(rectArea({ x: 0, y: 0, w: 4, h: 5 })).toBe(20))
})

describe('decideFrame', () => {
  const dirty = { x: 100, y: 100, w: 200, h: 100 }
  it('gửi vùng nhỏ khi vùng thay đổi nhỏ', () => {
    expect(decideFrame(st(), dirty, frame, 100)).toEqual({ action: 'send', rect: dirty, pending: null })
  })
  it('gửi toàn khung khi vùng thay đổi quá nửa', () => {
    expect(decideFrame(st(), { x: 0, y: 0, w: 1920, h: 700 }, frame, 100)).toEqual({ action: 'send', rect: { x: 0, y: 0, w: 1920, h: 1080 }, pending: null })
  })
  it('bỏ khung khi renderer chưa ack (inFlight đầy) và nhớ vùng bẩn', () => {
    expect(decideFrame(st({ inFlight: 2 }), dirty, frame, 100)).toEqual({ action: 'drop', pending: dirty })
  })
  it('bỏ khung khi đến quá sớm so với fps', () => {
    expect(decideFrame(st({ lastSentAt: 90 }), dirty, frame, 100).action).toBe('drop')
  })
  it('khung sau gửi kèm hợp vùng bẩn đã bỏ', () => {
    const first = decideFrame(st({ inFlight: 2 }), dirty, frame, 100)
    const second = decideFrame(st({ pending: first.pending }), { x: 400, y: 100, w: 100, h: 100 }, frame, 200)
    expect(second).toEqual({ action: 'send', rect: { x: 100, y: 100, w: 400, h: 100 }, pending: null })
  })
  it('vùng bẩn được cắt trong khung', () => {
    expect(decideFrame(st(), { x: -10, y: 1000, w: 100, h: 500 }, frame, 100)).toEqual({ action: 'send', rect: { x: 0, y: 1000, w: 90, h: 80 }, pending: null })
  })
  it('vùng rỗng thì bỏ qua', () => {
    expect(decideFrame(st(), { x: 0, y: 0, w: 0, h: 0 }, frame, 100).action).toBe('drop')
  })
})

describe('FrameMailbox', () => {
  function setup(max = 2) {
    const resolvers: Array<{ item: number; ok: () => void; fail: (e: unknown) => void }> = []
    const discarded: number[] = []
    const errors: unknown[] = []
    const box = new FrameMailbox<number>(
      {
        send: (item) => new Promise<void>((ok, fail) => resolvers.push({ item, ok, fail })),
        discard: (i) => discarded.push(i),
        onError: (e) => errors.push(e)
      },
      max
    )
    return { box, resolvers, discarded, errors }
  }
  const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

  it('gửi ngay khi còn chỗ', () => {
    const { box, resolvers } = setup()
    box.push(1)
    box.push(2)
    expect(resolvers.map((r) => r.item)).toEqual([1, 2])
  })
  it('đầy thì chỉ giữ khung mới nhất và giải phóng khung cũ bị thay', () => {
    const { box, resolvers, discarded } = setup()
    box.push(1)
    box.push(2)
    box.push(3)
    box.push(4)
    box.push(5)
    expect(resolvers).toHaveLength(2)
    expect(discarded).toEqual([3, 4])
    expect(box.replaced).toBe(2)
  })
  it('khung đang giữ được gửi ngay khi một lần gửi xong', async () => {
    const { box, resolvers } = setup()
    box.push(1)
    box.push(2)
    box.push(3)
    resolvers[0].ok()
    await flush()
    expect(resolvers.map((r) => r.item)).toEqual([1, 2, 3])
  })
  it('lỗi gửi được báo và không chặn khung sau', async () => {
    const { box, resolvers, errors } = setup(1)
    box.push(1)
    box.push(2)
    resolvers[0].fail(new Error('x'))
    await flush()
    expect(errors).toHaveLength(1)
    expect(resolvers.map((r) => r.item)).toEqual([1, 2])
  })
  it('send ném đồng bộ cũng được coi là lỗi', async () => {
    const errors: unknown[] = []
    const box = new FrameMailbox<number>({ send: () => { throw new Error('sync') }, discard: () => {}, onError: (e) => errors.push(e) })
    box.push(1)
    await flush()
    expect(errors).toHaveLength(1)
  })
  it('đóng hộp: giải phóng khung đang giữ và khung đến sau', async () => {
    const { box, resolvers, discarded } = setup(1)
    box.push(1)
    box.push(2)
    box.close()
    expect(discarded).toEqual([2])
    box.push(3)
    expect(discarded).toEqual([2, 3])
    resolvers[0].ok()
    await flush()
    expect(resolvers).toHaveLength(1)
  })
})
