import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { FADER_FLOOR_DB, clampDb, dbToPos, formatDb, posToDb } from '../../engine/audio/math'

export interface FaderProps {
  db: number
  onChange: (db: number) => void
  /** Accessible name, e.g. "Fader Mic 1". */
  label: string
  disabled?: boolean
}

const UNITY_POS = dbToPos(0)

/** Vertical fader: drag, arrows +-1 dB, Shift/PageUp/PageDown +-6 dB, Home = 0 dB, End = -inf, double-click resets to 0 dB. */
export function Fader({ db, onChange, label, disabled }: FaderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const pos = dbToPos(db)

  const fromPointer = (e: PointerEvent) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.height === 0) return
    const p = 1 - (e.clientY - rect.top) / rect.height
    onChange(clampDb(posToDb(Math.min(1, Math.max(0, p)))))
  }

  const onPointerDown = (e: PointerEvent) => {
    if (disabled || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    fromPointer(e)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (disabled) return
    const base = Number.isFinite(db) ? db : FADER_FLOOR_DB
    let step = 0
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        step = e.shiftKey ? 6 : 1
        break
      case 'ArrowDown':
      case 'ArrowLeft':
        step = e.shiftKey ? -6 : -1
        break
      case 'PageUp':
        step = 6
        break
      case 'PageDown':
        step = -6
        break
      case 'Home':
        e.preventDefault()
        onChange(0)
        return
      case 'End':
        e.preventDefault()
        onChange(-Infinity)
        return
      default:
        return
    }
    e.preventDefault()
    onChange(clampDb(base + step))
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(pos.toFixed(3))}
      aria-valuetext={Number.isFinite(db) ? `${formatDb(db)} dB` : 'Tắt tiếng hoàn toàn'}
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onDoubleClick={() => !disabled && onChange(0)}
      onKeyDown={onKeyDown}
      className="group relative h-full w-7 cursor-ns-resize touch-none select-none rounded outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
    >
      {/* rail */}
      <div className="absolute inset-y-1 left-1/2 w-1 -translate-x-1/2 rounded-full bg-[#232A36]" />
      {/* 0 dB tick */}
      <div
        className="absolute left-1 right-1 h-px bg-[#8A93A6]"
        style={{ bottom: `${UNITY_POS * 100}%` }}
        aria-hidden
      />
      {/* thumb */}
      <div
        className="absolute left-0 right-0 h-3 rounded-sm border border-[#8A93A6] bg-[#E6E9EF] shadow group-hover:bg-white group-focus-visible:border-[#6366F1]"
        style={{ bottom: `${pos * 100}%`, transform: 'translateY(50%)' }}
        aria-hidden
      >
        <div className="absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-[#0B0D12]" />
      </div>
    </div>
  )
}
