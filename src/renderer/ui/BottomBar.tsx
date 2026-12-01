import { OVERLAY_COUNT } from '@shared/types'
import { useStore } from '../store/useStore'
import { OutputButton } from './OutputButtons'
import { OutputWindowButton } from './OutputWindowButton'

function OverlayButton({ channel }: { channel: number }) {
  const slot = useStore((s) => s.production.overlays[channel])
  const name = useStore((s) => s.production.inputs.find((i) => i.id === slot.inputId)?.name)
  const dispatch = useStore((s) => s.dispatch)
  return (
    <button
      aria-pressed={slot.on}
      disabled={!slot.inputId}
      aria-label={`Overlay ${channel + 1}${name ? `: ${name}` : ' (chưa gán)'}`}
      title={slot.inputId ? `Bật/tắt Overlay ${channel + 1} (F${channel + 1})` : `Overlay ${channel + 1}: gán input từ ô input bên trên`}
      className={`btn min-w-[116px] justify-start ${slot.on ? '!border-accent !bg-accent !text-white' : ''}`}
      onClick={() => dispatch({ type: 'toggleOverlay', channel })}
    >
      <span className="font-bold tabular-nums">{channel + 1}</span>
      <span className="truncate text-[11px] font-normal opacity-80">{name ?? 'Trống'}</span>
      <kbd className="ml-auto text-[10px] opacity-60">F{channel + 1}</kbd>
    </button>
  )
}

export function BottomBar() {
  return (
    <footer className="flex h-11 shrink-0 items-center gap-3 border-t border-line bg-panel px-3">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-mute">Overlay</span>
      <div className="flex gap-1.5">
        {Array.from({ length: OVERLAY_COUNT }, (_, c) => (
          <OverlayButton key={c} channel={c} />
        ))}
      </div>
      <div className="flex-1" />
      <OutputButton kind="record" />
      <OutputButton kind="stream" />
      <OutputWindowButton />
    </footer>
  )
}
