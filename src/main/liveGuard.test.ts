import { describe, expect, it } from 'vitest'
import { createLiveGuard } from './liveGuard'

// Quy ước như os.constants.priority: số càng nhỏ, ưu tiên càng cao (above = -7, normal = 0).
function setup(initial: Record<number, number>) {
  const prio = { ...initial }
  const calls: string[] = []
  const g = createLiveGuard({
    startBlocker: () => (calls.push('start'), 7),
    stopBlocker: (id) => void calls.push(`stop${id}`),
    getPids: () => Object.keys(prio).map(Number),
    getPriority: (pid) => prio[pid],
    setPriority: (pid, pr) => {
      if (pid === 99) throw new Error('gone')
      prio[pid] = pr
    },
    above: -7
  })
  return { g, calls, prio }
}

describe('liveGuard', () => {
  it('bật: chặn suspend và nâng ưu tiên tiến trình đang ở mức thấp hơn', () => {
    const { g, calls, prio } = setup({ 1: 0, 2: 0 })
    g.set(true)
    expect(g.active).toBe(true)
    expect(calls).toEqual(['start'])
    expect(prio).toEqual({ 1: -7, 2: -7 })
  })
  it('tắt: trả lại đúng mức ban đầu và nhả blocker', () => {
    const { g, calls, prio } = setup({ 1: 0, 2: 10 })
    g.set(true)
    g.set(false)
    expect(g.active).toBe(false)
    expect(calls).toEqual(['start', 'stop7'])
    expect(prio).toEqual({ 1: 0, 2: 10 })
  })
  it('không hạ tiến trình vốn đã cao hơn (GPU process -7 / -15)', () => {
    const { g, prio } = setup({ 1: -7, 2: -15 })
    g.set(true)
    g.set(false)
    expect(prio).toEqual({ 1: -7, 2: -15 })
  })
  it('bật lặp lại không tạo blocker mới, chỉ nâng tiến trình mới sinh', () => {
    const { g, calls, prio } = setup({ 1: 0 })
    g.set(true)
    prio[3] = 0
    g.set(true)
    expect(calls.filter((c) => c === 'start')).toHaveLength(1)
    expect(prio[3]).toBe(-7)
    g.set(false)
    expect(prio[3]).toBe(0)
  })
  it('tắt khi chưa bật là no-op; lỗi setPriority không làm hỏng', () => {
    const { g, calls, prio } = setup({ 99: 0, 1: 0 })
    g.set(false)
    expect(calls).toEqual([])
    expect(() => g.set(true)).not.toThrow()
    expect(prio[1]).toBe(-7)
  })
})
