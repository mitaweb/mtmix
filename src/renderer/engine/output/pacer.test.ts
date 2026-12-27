import { describe, expect, it } from 'vitest'
import { FramePacer } from './pacer'

const HZ60 = 1000 / 60

/** Chạy `n` khung 60 Hz, mỗi khung lệch `jitter(i)` ms; trả về thời điểm các khung được nhận. */
function run(n: number, jitter: (i: number) => number, hz = HZ60): number[] {
  const p = new FramePacer(30)
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const now = 1000 + i * hz + jitter(i)
    if (p.due(now)) out.push(now)
  }
  return out
}
const gaps = (t: number[]): number[] => t.slice(1).map((v, i) => v - t[i])

describe('FramePacer', () => {
  it('nhịp 60 Hz đều: nhận đúng một nửa số khung', () => {
    expect(run(600, () => 0)).toHaveLength(300)
  })
  it('khung đến sớm / muộn vài ms không làm mất nhịp (không có khoảng hở 50 ms)', () => {
    const t = run(600, (i) => [0, 3, -3, 4, -4, 2, -2][i % 7])
    expect(t).toHaveLength(300)
    expect(Math.max(...gaps(t))).toBeLessThan(45)
  })
  it('một khung trễ không kéo lệch các khung sau', () => {
    const t = run(120, (i) => (i === 40 ? 12 : 0))
    expect(t.length).toBeGreaterThanOrEqual(59)
    expect(gaps(t).filter((g) => g > 45).length).toBeLessThanOrEqual(1)
  })
  it('lịch rơi đúng giữa hai khung: tự khớp pha, không lúc sớm lúc trễ (17 / 50 ms)', () => {
    for (let phase = -HZ60; phase <= HZ60; phase += HZ60 / 16) {
      const p = new FramePacer(30)
      p.due(1000 + phase) // khung đầu lệch pha so với các khung sau
      const t: number[] = []
      for (let i = 2; i < 602; i++) {
        const now = 1000 + i * HZ60 + ((i * 7919) % 11) / 11 - 0.5 // rung ±0,5 ms
        if (p.due(now)) t.push(now)
      }
      const bad = gaps(t.slice(15)).filter((g) => g > 45 || g < 20).length // cho nửa giây đầu để khớp pha
      expect(bad, `phase ${phase.toFixed(1)}`).toBe(0)
    }
  })
  it('sau khi treo lâu thì tiếp tục ngay, không chép dồn để bù', () => {
    const p = new FramePacer(30)
    expect(p.due(0)).toBe(true)
    expect(p.due(1000)).toBe(true)
    expect(p.due(1000 + HZ60)).toBe(false)
    expect(p.due(1000 + 2 * HZ60)).toBe(true)
  })
  it('màn 144 Hz vẫn khoảng 30 khung/giây; nguồn chậm hơn 30 thì khung nào cũng nhận', () => {
    const n = run(1440, () => 0, 1000 / 144).length
    expect(n).toBeGreaterThanOrEqual(298)
    expect(n).toBeLessThanOrEqual(310)
    expect(run(100, () => 0, 40)).toHaveLength(100)
  })
  it('reset: khung kế tiếp luôn được nhận', () => {
    const p = new FramePacer(30)
    p.due(0)
    p.reset()
    expect(p.due(1)).toBe(true)
  })
})
