const pad2 = (n: number): string => String(n).padStart(2, '0')

/**
 * Vị trí x (cạnh trái của chữ) của dòng chữ chạy: vào từ mép phải, ra khỏi mép trái rồi lặp lại.
 * `speedPxPerSec` đã quy ra pixel của khung thực tế.
 */
export function tickerOffset(elapsedMs: number, speedPxPerSec: number, textW: number, viewW: number): number {
  const period = viewW + Math.max(0, textW)
  if (!(period > 0)) return 0
  const dist = (Math.max(0, elapsedMs) * Math.max(0, speedPxPerSec)) / 1000
  return viewW - (dist % period)
}

/** Định dạng giờ theo token HH (24h), hh (12h), mm, ss, A (AM/PM). offset null = múi giờ máy. */
export function formatClock(epochMs: number, format: string, utcOffsetMinutes: number | null): string {
  const local = utcOffsetMinutes === null
  const d = new Date(local ? epochMs : epochMs + utcOffsetMinutes * 60_000)
  const h = local ? d.getHours() : d.getUTCHours()
  const m = local ? d.getMinutes() : d.getUTCMinutes()
  const s = local ? d.getSeconds() : d.getUTCSeconds()
  return format.replace(/HH|hh|mm|ss|A/g, (tok) => {
    switch (tok) {
      case 'HH':
        return pad2(h)
      case 'hh':
        return pad2(h % 12 === 0 ? 12 : h % 12)
      case 'mm':
        return pad2(m)
      case 'ss':
        return pad2(s)
      default:
        return h < 12 ? 'AM' : 'PM'
    }
  })
}

/** MM:SS (phút không giới hạn 59). Đếm xuống làm tròn lên (còn 0,4 s vẫn hiện 00:01), đếm lên làm tròn xuống. */
export function formatMinSec(ms: number, round: 'floor' | 'ceil'): string {
  const totalSec = Math.max(0, round === 'ceil' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000))
  return `${pad2(Math.floor(totalSec / 60))}:${pad2(totalSec % 60)}`
}

/** H:MM:SS khi từ 1 giờ trở lên, ngược lại MM:SS. */
export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  if (h <= 0) return formatMinSec(ms, 'ceil')
  return `${h}:${pad2(Math.floor((totalSec % 3600) / 60))}:${pad2(totalSec % 60)}`
}

export type CountdownTone = 'normal' | 'warn' | 'done'

/** Đổi màu khi còn dưới `warnBelowSec` giây (mặc định 10), 'done' khi hết giờ. */
export function countdownTone(remainingMs: number, warnBelowSec = 10): CountdownTone {
  if (remainingMs <= 0) return 'done'
  return remainingMs < warnBelowSec * 1000 ? 'warn' : 'normal'
}

export interface TabularLayout {
  chars: { ch: string; x: number }[]
  width: number
}

/** Số có bề rộng bằng nhau (tabular-nums): canvas không có font-variant-numeric nên tự căn từng ký tự. */
export function tabularLayout(text: string, measure: (ch: string) => number): TabularLayout {
  let digitW = 0
  for (let d = 0; d <= 9; d++) digitW = Math.max(digitW, measure(String(d)))
  let x = 0
  const chars: { ch: string; x: number }[] = []
  for (const ch of text) {
    chars.push({ ch, x })
    x += ch >= '0' && ch <= '9' ? digitW : measure(ch)
  }
  return { chars, width: x }
}
