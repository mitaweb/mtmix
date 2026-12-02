import { describe, expect, it } from 'vitest'
import { PptNavGate } from './pptNavGate'

const next = { cmd: 'next' } as const
const prev = { cmd: 'previous' } as const

describe('PptNavGate', () => {
  it('máy rảnh: lệnh điều hướng đi ngay', () => {
    const g = new PptNavGate()
    expect(g.submit(next, 0)).toEqual([next])
  })

  it('đang bận: chỉ giữ tối đa `cap` bước chờ, bước thừa bị bỏ', () => {
    const g = new PptNavGate({ cap: 2 })
    expect(g.submit(next, 0)).toEqual([next])
    for (let i = 1; i <= 10; i++) expect(g.submit(next, i * 50)).toEqual([])
    // sau mỗi ack chỉ phát đúng một bước; tổng = 1 đang chạy + 2 chờ
    expect(g.ack(600)).toEqual([next])
    expect(g.ack(700)).toEqual([next])
    expect(g.ack(800)).toEqual([])
  })

  it('đổi chiều khi bận: giữ bước mới nhất, bỏ bước cũ nhất', () => {
    const g = new PptNavGate({ cap: 2 })
    g.submit(next, 0)
    g.submit(next, 10)
    g.submit(next, 20)
    g.submit(prev, 30)
    expect(g.ack(100)).toEqual([next])
    expect(g.ack(110)).toEqual([prev])
  })

  it('goto/first/last thay thế mọi bước đang chờ', () => {
    const g = new PptNavGate({ cap: 2 })
    g.submit(next, 0)
    g.submit(next, 10)
    g.submit({ cmd: 'goto', n: 7 }, 20)
    expect(g.ack(100)).toEqual([{ cmd: 'goto', n: 7 }])
    expect(g.ack(200)).toEqual([])
    g.submit({ cmd: 'last' }, 300)
    g.submit(next, 310)
    expect(g.ack(400)).toEqual([next])
  })

  it('lệnh không điều hướng (đen/trắng/tiếp tục/nudge) không bị chặn và không đổi hàng chờ', () => {
    const g = new PptNavGate()
    g.submit(next, 0)
    g.submit(next, 10)
    expect(g.submit({ cmd: 'black' }, 20)).toEqual([{ cmd: 'black' }])
    expect(g.submit({ cmd: 'nudge' }, 30)).toEqual([{ cmd: 'nudge' }])
    expect(g.ack(100)).toEqual([next])
  })

  it('ack thừa khi không có gì chờ thì vô hại và máy rảnh trở lại', () => {
    const g = new PptNavGate()
    expect(g.ack(0)).toEqual([])
    expect(g.submit(next, 5)).toEqual([next])
  })

  it('không nhận ack quá lâu: coi như rảnh để không treo vĩnh viễn', () => {
    const g = new PptNavGate({ staleMs: 3000 })
    g.submit(next, 0)
    expect(g.submit(next, 2000)).toEqual([])
    expect(g.submit(next, 3500)).toEqual([next])
  })

  it('start/end/quit xoá hàng chờ', () => {
    const g = new PptNavGate()
    g.submit(next, 0)
    g.submit(next, 10)
    expect(g.submit({ cmd: 'end' }, 20)).toEqual([{ cmd: 'end' }])
    expect(g.ack(30)).toEqual([])
    expect(g.submit(next, 40)).toEqual([next])
  })
})
