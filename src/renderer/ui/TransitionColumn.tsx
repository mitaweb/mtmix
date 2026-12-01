import { Blend, MoveRight, PanelLeftOpen, Scissors, ZoomIn } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useRef } from 'react'
import type { TransitionType } from '@shared/types'
import { MAX_DURATION_MS, MIN_DURATION_MS } from '../store/production'
import { nowMs, useStore } from '../store/useStore'

const BUTTONS: { kind: TransitionType; label: string; Icon: LucideIcon }[] = [
  { kind: 'cut', label: 'Cut', Icon: Scissors },
  { kind: 'fade', label: 'Fade', Icon: Blend },
  { kind: 'wipe', label: 'Wipe', Icon: PanelLeftOpen },
  { kind: 'slide', label: 'Slide', Icon: MoveRight },
  { kind: 'zoom', label: 'Zoom', Icon: ZoomIn }
]

function TBar() {
  const progress = useStore((s) => s.production.transition?.progress ?? 0)
  const manual = useStore((s) => s.production.transition?.mode === 'manual')
  const auto = useStore((s) => s.production.transition?.mode === 'auto')
  const dispatch = useStore((s) => s.dispatch)
  const track = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const locked = useRef(false) // đã kéo tới đáy: khoá cho tới khi nhả chuột

  const posFromEvent = (clientY: number): number => {
    const r = track.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (clientY - r.top) / r.height))
  }
  const send = (p: number): void => dispatch({ type: 'tbar', position: p, now: nowMs() })

  const shown = dragging.current && locked.current ? 0 : progress

  return (
    <div className="flex min-h-[120px] flex-1 flex-col items-center gap-1">
      <span className="text-[10px] font-medium uppercase tracking-wide text-mute">T-bar</span>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="T-bar chuyển cảnh"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shown * 100)}
        title="Kéo T-bar xuống để chuyển Preview sang Program"
        className={`relative w-9 flex-1 touch-none rounded border border-line bg-bg ${auto ? 'opacity-70' : 'cursor-grab'}`}
        onPointerDown={(e) => {
          if (auto) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragging.current = true
          locked.current = false
          send(posFromEvent(e.clientY))
        }}
        onPointerMove={(e) => {
          if (!dragging.current || locked.current) return
          const p = posFromEvent(e.clientY)
          if (p >= 1) locked.current = true
          send(p)
        }}
        onPointerUp={() => {
          dragging.current = false
          locked.current = false
        }}
        onKeyDown={(e) => {
          if (auto) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            send(Math.min(1, Math.max(0, progress + (e.key === 'ArrowDown' ? 0.05 : -0.05))))
          }
        }}
      >
        <div className="absolute inset-y-2 left-1/2 w-1 -translate-x-1/2 rounded bg-line" />
        <div
          className={`absolute left-0 right-0 h-4 rounded border ${manual || auto ? 'border-accent bg-accent' : 'border-mute bg-panel2'}`}
          style={{ top: `calc(${shown} * (100% - 16px))` }}
        />
      </div>
      <span className="text-[11px] tabular-nums text-mute">{Math.round(shown * 100)}%</span>
    </div>
  )
}

export function TransitionColumn() {
  const dispatch = useStore((s) => s.dispatch)
  const durationMs = useStore((s) => s.production.durationMs)
  const activeKind = useStore((s) => s.production.transition?.kind ?? null)
  const canGo = useStore((s) => {
    const p = s.production
    return !p.transition && !!p.previewId && p.previewId !== p.programId
  })

  return (
    <aside className="flex w-[132px] shrink-0 flex-col gap-1.5 self-stretch" aria-label="Chuyển cảnh">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-mute">Chuyển cảnh</span>
      {BUTTONS.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          disabled={!canGo && activeKind !== kind}
          aria-pressed={activeKind === kind}
          aria-label={`${label}${kind === 'cut' ? ' (Space)' : kind === 'fade' ? ' (Enter)' : ''}`}
          title={`${label}: chuyển Preview sang Program${kind === 'cut' ? ' (Space)' : kind === 'fade' ? ' (Enter)' : ''}`}
          className={`btn justify-start ${activeKind === kind ? '!border-accent !bg-accent !text-white' : ''}`}
          onClick={() => dispatch({ type: 'startTransition', kind, now: nowMs() })}
        >
          <Icon size={14} /> {label}
        </button>
      ))}
      <label className="mt-1">
        <span className="label">Thời lượng (ms)</span>
        <input
          type="number"
          className="field"
          min={MIN_DURATION_MS}
          max={MAX_DURATION_MS}
          step={50}
          value={durationMs}
          aria-label="Thời lượng chuyển cảnh, mili giây"
          onChange={(e) => dispatch({ type: 'setDuration', ms: Number(e.target.value) || 0 })}
        />
      </label>
      <TBar />
    </aside>
  )
}
