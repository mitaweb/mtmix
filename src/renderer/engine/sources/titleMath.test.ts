import { describe, expect, it } from 'vitest'
import { countdownTone, formatClock, formatCountdown, formatMinSec, tabularLayout, tickerOffset } from './titleMath'

describe('tickerOffset', () => {
  it('starts at the right edge and moves left at the given speed', () => {
    expect(tickerOffset(0, 100, 500, 1000)).toBe(1000)
    expect(tickerOffset(1000, 100, 500, 1000)).toBe(900)
    expect(tickerOffset(5000, 200, 500, 1000)).toBe(0)
  })
  it('wraps after the text fully leaves the left edge', () => {
    // period = 1500 px; at 1500 px travelled it is back at the start
    expect(tickerOffset(15_000, 100, 500, 1000)).toBe(1000)
    expect(tickerOffset(14_000, 100, 500, 1000)).toBe(1000 - 1400)
  })
  it('is safe with zero sizes or negative time', () => {
    expect(tickerOffset(100, 100, 0, 0)).toBe(0)
    expect(tickerOffset(-5, 100, 10, 100)).toBe(100)
  })
})

describe('formatClock', () => {
  // 2024-01-02T15:04:05Z
  const t = Date.UTC(2024, 0, 2, 15, 4, 5)
  it('formats 24h', () => {
    expect(formatClock(t, 'HH:mm:ss', 0)).toBe('15:04:05')
    expect(formatClock(t, 'HH:mm', 0)).toBe('15:04')
  })
  it('applies a UTC offset (Hanoi = +420)', () => {
    expect(formatClock(t, 'HH:mm:ss', 420)).toBe('22:04:05')
    expect(formatClock(t, 'HH:mm', 540)).toBe('00:04')
  })
  it('formats 12h with AM/PM, noon and midnight as 12', () => {
    expect(formatClock(t, 'hh:mm:ss A', 0)).toBe('03:04:05 PM')
    expect(formatClock(Date.UTC(2024, 0, 2, 0, 5, 0), 'hh:mm A', 0)).toBe('12:05 AM')
    expect(formatClock(Date.UTC(2024, 0, 2, 12, 5, 0), 'hh:mm A', 0)).toBe('12:05 PM')
  })
  it('uses local time when offset is null', () => {
    const d = new Date(t)
    expect(formatClock(t, 'HH:mm', null)).toBe(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
  })
})

describe('countdown formatting', () => {
  it('rounds remaining time up to whole seconds', () => {
    expect(formatCountdown(10_000)).toBe('00:10')
    expect(formatCountdown(9_001)).toBe('00:10')
    expect(formatCountdown(400)).toBe('00:01')
    expect(formatCountdown(0)).toBe('00:00')
  })
  it('shows hours from 1 h up', () => {
    expect(formatCountdown(3_600_000)).toBe('1:00:00')
    expect(formatCountdown(3_725_000)).toBe('1:02:05')
    expect(formatCountdown(59 * 60_000 + 59_000)).toBe('59:59')
  })
  it('formatMinSec lets minutes exceed 59 and floors for count-up', () => {
    expect(formatMinSec(90 * 60_000 + 59_900, 'floor')).toBe('90:59')
    expect(formatMinSec(61_000, 'ceil')).toBe('01:01')
  })
  it('switches tone below 10 s and when done', () => {
    expect(countdownTone(10_000)).toBe('normal')
    expect(countdownTone(9_999)).toBe('warn')
    expect(countdownTone(1)).toBe('warn')
    expect(countdownTone(0)).toBe('done')
    expect(countdownTone(25_000, 30)).toBe('warn')
  })
})

describe('tabularLayout', () => {
  const widths: Record<string, number> = { '0': 10, '1': 6, '2': 10, '3': 10, '4': 10, '5': 10, '6': 10, '7': 9, '8': 10, '9': 10, ':': 4 }
  const measure = (c: string) => widths[c] ?? 8
  it('gives every digit the widest digit advance', () => {
    const l = tabularLayout('11:11', measure)
    expect(l.chars.map((c) => c.x)).toEqual([0, 10, 20, 24, 34])
    expect(l.width).toBe(44)
  })
  it('has the same width for any digits', () => {
    expect(tabularLayout('00:00', measure).width).toBe(tabularLayout('11:11', measure).width)
  })
})
