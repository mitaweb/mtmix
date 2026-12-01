import { dbToGain } from '../audio/math'

export interface BarRect {
  /** Toạ độ chuẩn hoá 0..1 theo khung. */
  x: number
  y: number
  w: number
  h: number
  color: string
}

export const TONE_HZ = 1000
export const TONE_DBFS = -20
/** Biên độ tuyến tính của tone: -20 dBFS = 0,1. */
export const TONE_GAIN = dbToGain(TONE_DBFS)

const SIDE = 240 / 1920 // cột hai bên (gray/…): 240 px trên khung 1920
const UNIT = (1 - 2 * SIDE) / 7 // 7 sọc ở giữa

const gray = (pct: number): string => {
  const v = Math.round((pct / 100) * 255)
  const h = v.toString(16).padStart(2, '0')
  return `#${h}${h}${h}`
}

/**
 * Sọc màu kiểu SMPTE HD (xấp xỉ ARIB STD-B28 / RP 219-1, 4 hàng):
 *  A (7/12): xám 40% | trắng, vàng, lục lam, lục, tím, đỏ, lam (75%) | xám 40%
 *  B (1/12): lục lam 100% | lam, đen, tím, đen, lục lam, đen, trắng 75% | vàng 100%
 *  C (1/12): lam 100% | 7 bậc xám 0-100% | đỏ 100%
 *  D (3/12): xám 15% | -I, trắng 100% (2 đơn vị), +Q, đen, PLUGE (-2/0/+2%), đen | xám 15%
 */
export function smpteHdBars(): BarRect[] {
  const out: BarRect[] = []
  const row = (y: number, h: number, left: string, mid: { color: string; units?: number }[], right: string): void => {
    out.push({ x: 0, y, w: SIDE, h, color: left })
    let x = SIDE
    for (const m of mid) {
      const w = UNIT * (m.units ?? 1)
      out.push({ x, y, w, h, color: m.color })
      x += w
    }
    out.push({ x: 1 - SIDE, y, w: SIDE, h, color: right })
  }
  const yA = 0
  const hA = 7 / 12
  row(yA, hA, gray(40), ['#BFBFBF', '#BFBF00', '#00BFBF', '#00BF00', '#BF00BF', '#BF0000', '#0000BF'].map((color) => ({ color })), gray(40))
  row(hA, 1 / 12, '#00FFFF', ['#0000BF', '#101010', '#BF00BF', '#101010', '#00BFBF', '#101010', '#BFBFBF'].map((color) => ({ color })), '#FFFF00')
  row(8 / 12, 1 / 12, '#0000FF', [0, 1, 2, 3, 4, 5, 6].map((i) => ({ color: gray((i / 6) * 100) })), '#FF0000')

  // Hàng D có PLUGE chia nhỏ một đơn vị làm 3 ô.
  const yD = 9 / 12
  const hD = 3 / 12
  out.push({ x: 0, y: yD, w: SIDE, h: hD, color: gray(15) })
  let x = SIDE
  const push = (w: number, color: string): void => {
    out.push({ x, y: yD, w, h: hD, color })
    x += w
  }
  push(UNIT, '#00214C') // -I
  push(UNIT * 2, '#FFFFFF')
  push(UNIT, '#32006A') // +Q
  push(UNIT, '#101010')
  push(UNIT / 3, '#070707') // PLUGE -2%
  push(UNIT / 3, '#101010') // 0%
  push(UNIT / 3, '#191919') // +2%
  push(UNIT, '#101010')
  out.push({ x: 1 - SIDE, y: yD, w: SIDE, h: hD, color: gray(15) })
  return out
}
