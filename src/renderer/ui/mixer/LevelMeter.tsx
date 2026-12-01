import { useEffect, useRef } from 'react'
import { initialPeakHold, meterZone, updatePeakHold, MIN_DB, type Level, type MeterZone } from '../../engine/audio/math'

export const METER_FLOOR_DB = -60
const FRAME_MS = 1000 / 30
const RELEASE_DB_PER_SEC = 40

const ZONE_COLOR: Record<MeterZone, string> = {
  green: '#22C55E',
  amber: '#F59E0B',
  red: '#EF4444'
}
const TRACK_COLOR = '#0B0D12'

/** 0 at the floor, 1 at 0 dBFS. */
function dbToFraction(db: number): number {
  if (!(db > METER_FLOOR_DB)) return 0
  return Math.min(1, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)
}

export interface LevelMeterProps {
  /** Polled from rAF at ~30 fps. Must be cheap; never triggers a React render. */
  getLevel: () => Level | undefined
  /** Accessible name, e.g. "Mức âm Mic 1". */
  label: string
  className?: string
}

/** Vertical peak meter drawn on a canvas. Colour zones: green < -18, amber < -6, red above. */
export function LevelMeter({ getLevel, label, className }: LevelMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const getLevelRef = useRef(getLevel)
  getLevelRef.current = getLevel

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let lastDraw = 0
    let lastTs = 0
    let shown = MIN_DB
    let hold = initialPeakHold()
    let width = 0
    let height = 0

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width * dpr))
      height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw)
      if (ts - lastDraw < FRAME_MS - 2) return
      const dt = lastTs ? (ts - lastTs) / 1000 : 0
      lastDraw = ts
      lastTs = ts

      const level = getLevelRef.current()
      const peak = level ? level.peakDb : MIN_DB
      shown = Math.max(peak, shown - RELEASE_DB_PER_SEC * dt)
      hold = updatePeakHold(hold, peak, ts)

      ctx.fillStyle = TRACK_COLOR
      ctx.fillRect(0, 0, width, height)

      // Bar, one slice per colour zone so the colour reflects the level band.
      const zones: Array<[number, number, MeterZone]> = [
        [METER_FLOOR_DB, -18, 'green'],
        [-18, -6, 'amber'],
        [-6, 0, 'red']
      ]
      const barFrac = dbToFraction(shown)
      for (const [lo, hi, zone] of zones) {
        const top = Math.min(barFrac, dbToFraction(hi))
        const bottom = dbToFraction(lo)
        if (top <= bottom) continue
        ctx.fillStyle = ZONE_COLOR[zone]
        ctx.fillRect(0, height * (1 - top), width, height * (top - bottom))
      }

      // Hold tick.
      const holdFrac = dbToFraction(hold.db)
      if (holdFrac > 0) {
        ctx.fillStyle = ZONE_COLOR[meterZone(hold.db)]
        const th = Math.max(2, Math.round(height * 0.012))
        ctx.fillRect(0, Math.min(height - th, height * (1 - holdFrac)), width, th)
      }
    }
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      role="meter"
      aria-label={label}
      aria-valuemin={METER_FLOOR_DB}
      aria-valuemax={0}
      className={className ?? 'h-full w-2.5 rounded-sm bg-[#0B0D12]'}
    />
  )
}
