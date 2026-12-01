/** Pure audio math helpers (no DOM, no Web Audio). */

export const MIN_DB = -100
export const MAX_FADER_DB = 10
/** Below this the fader snaps to -infinity. */
export const FADER_FLOOR_DB = -90

export type MeterZone = 'green' | 'amber' | 'red'

export function dbToGain(db: number): number {
  if (!Number.isFinite(db)) return db > 0 ? Infinity : 0
  return Math.pow(10, db / 20)
}

export function gainToDb(gain: number): number {
  if (gain <= 0) return -Infinity
  return 20 * Math.log10(gain)
}

/** Broadcast-console style fader law: [position, dB] knots, linear in between. */
const KNOTS: ReadonlyArray<readonly [number, number]> = [
  [0, FADER_FLOOR_DB],
  [0.05, -60],
  [0.25, -40],
  [0.5, -20],
  [0.75, 0],
  [1, MAX_FADER_DB]
]

/** Fader position 0..1 -> dB. 0 -> -Infinity, 0.75 -> 0 dB, 1 -> +10 dB. */
export function posToDb(pos: number): number {
  if (!(pos > 0)) return -Infinity
  const p = Math.min(1, pos)
  for (let i = 1; i < KNOTS.length; i++) {
    const [p1, d1] = KNOTS[i]
    if (p <= p1) {
      const [p0, d0] = KNOTS[i - 1]
      return d0 + ((p - p0) / (p1 - p0)) * (d1 - d0)
    }
  }
  return MAX_FADER_DB
}

/** dB -> fader position 0..1 (inverse of posToDb). */
export function dbToPos(db: number): number {
  if (!(db > FADER_FLOOR_DB)) return 0
  if (db >= MAX_FADER_DB) return 1
  for (let i = 1; i < KNOTS.length; i++) {
    const [p1, d1] = KNOTS[i]
    if (db <= d1) {
      const [p0, d0] = KNOTS[i - 1]
      return p0 + ((db - d0) / (d1 - d0)) * (p1 - p0)
    }
  }
  return 1
}

/** Clamp to the fader range; anything at or below the floor becomes -Infinity. */
export function clampDb(db: number): number {
  if (Number.isNaN(db)) return -Infinity
  if (db <= FADER_FLOOR_DB) return -Infinity
  return Math.min(MAX_FADER_DB, db)
}

export function formatDb(db: number): string {
  if (!Number.isFinite(db)) return db > 0 ? '+∞' : '-∞'
  const r = Math.round(db * 10) / 10
  const s = Math.abs(r).toFixed(1)
  if (r > 0) return `+${s}`
  if (r < 0) return `-${s}`
  return s
}

export interface Level {
  peakDb: number
  rmsDb: number
}

function toDbFs(linear: number): number {
  if (linear <= 0) return MIN_DB
  return Math.max(MIN_DB, 20 * Math.log10(linear))
}

/** Peak and RMS of a time-domain buffer (samples -1..1) in dBFS, floored at MIN_DB. */
export function measureLevel(samples: Float32Array): Level {
  const n = samples.length
  if (n === 0) return { peakDb: MIN_DB, rmsDb: MIN_DB }
  let peak = 0
  let sumSq = 0
  for (let i = 0; i < n; i++) {
    const v = samples[i]
    const a = v < 0 ? -v : v
    if (a > peak) peak = a
    sumSq += v * v
  }
  return { peakDb: toDbFs(peak), rmsDb: toDbFs(Math.sqrt(sumSq / n)) }
}

export interface PeakHoldState {
  db: number
  holdUntil: number
  last: number
}

export function initialPeakHold(): PeakHoldState {
  return { db: MIN_DB, holdUntil: 0, last: 0 }
}

/**
 * Peak-hold indicator: jumps up instantly, holds for `holdMs`, then falls at
 * `decayDbPerSec` but never below the current level. Returns a new state.
 */
export function updatePeakHold(
  state: PeakHoldState,
  levelDb: number,
  nowMs: number,
  holdMs = 1000,
  decayDbPerSec = 20
): PeakHoldState {
  if (levelDb >= state.db) return { db: levelDb, holdUntil: nowMs + holdMs, last: nowMs }
  if (nowMs < state.holdUntil) return { ...state, last: nowMs }
  const from = Math.max(state.last, state.holdUntil)
  const dropped = state.db - (decayDbPerSec * Math.max(0, nowMs - from)) / 1000
  return { db: Math.max(levelDb, dropped), holdUntil: state.holdUntil, last: nowMs }
}

/** green < -18 dBFS, amber < -6 dBFS, red otherwise. */
export function meterZone(db: number): MeterZone {
  if (db < -18) return 'green'
  if (db < -6) return 'amber'
  return 'red'
}
