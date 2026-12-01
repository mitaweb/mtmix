import { AlertTriangle, Circle, Loader2, Radio, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { initOutputs, startOutput, stopOutput } from '../engine/capture/outputs'
import { formatElapsed, isOutputActive, outputLabel, outputTone, type OutputKind } from '../store/outputs'
import { useStore } from '../store/useStore'

/** Đồng hồ chạy theo `startedAt` khi `active`, cập nhật mỗi 500 ms. */
function useElapsed(startedAt: number | undefined, active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [active])
  return startedAt && active ? now - startedAt : 0
}

const TONE_CLASS = {
  idle: '',
  connecting: '!border-warn !text-warn',
  live: '!border-program !bg-program !text-white hover:!bg-[#dc3b3b]',
  stopping: 'opacity-70',
  error: '!border-program !text-program'
} as const

function ErrorPopover({ kind, onClose, onRetry }: { kind: OutputKind; onClose: () => void; onRetry: () => void }) {
  const st = useStore((s) => s.outputs[kind])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])
  const title = kind === 'record' ? 'Lỗi ghi hình' : 'Lỗi stream'
  return (
    <div
      ref={ref}
      role="alert"
      className="absolute bottom-full right-0 z-40 mb-2 w-[440px] rounded-md border border-program/60 bg-panel p-3 shadow-2xl"
    >
      <div className="mb-2 flex items-start gap-2">
        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-program" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold">{title}</p>
          <p className="mt-0.5 break-words text-[12px] text-ink">{st.error ?? 'Không rõ nguyên nhân.'}</p>
        </div>
        <button className="btn !min-h-0 !p-1" aria-label="Đóng" title="Đóng (Esc)" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {st.logTail.length > 0 && (
        <pre
          tabIndex={0}
          aria-label="Nhật ký ffmpeg"
          className="max-h-40 select-text overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-bg p-2 font-mono text-[11px] leading-4 text-mute"
        >
          {st.logTail.slice(-12).join('\n')}
        </pre>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button className="btn" onClick={() => useStore.getState().setSettingsOpen(true)}>
          Mở Cài đặt
        </button>
        <button className="btn btn-accent" onClick={onRetry}>
          Thử lại
        </button>
      </div>
    </div>
  )
}

export function OutputButton({ kind }: { kind: OutputKind }) {
  const st = useStore((s) => s.outputs[kind])
  const [popover, setPopover] = useState(false)
  const tone = outputTone(st.status)
  const active = isOutputActive(st.status)
  const elapsed = useElapsed(st.startedAt, active)

  useEffect(() => {
    initOutputs()
  }, [])
  // Tự mở bảng chi tiết khi có lỗi mới.
  useEffect(() => {
    setPopover(st.status === 'error')
  }, [st.status])

  const start = async (): Promise<void> => {
    setPopover(false)
    const { stream } = useStore.getState().settings
    await startOutput(
      kind,
      kind === 'stream'
        ? { videoBitsPerSecond: Math.round(stream.bitrateKbps * 1000 * 1.5), audioBitsPerSecond: stream.audioKbps * 1000 }
        : { videoBitsPerSecond: 8_000_000 }
    )
  }

  const onClick = (): void => {
    if (st.status === 'stopping') return
    if (active) void stopOutput(kind)
    else void start()
  }

  const idleIcon = kind === 'record' ? <Circle size={13} className="text-program" fill="currentColor" /> : <Radio size={14} />
  const noun = kind === 'record' ? 'ghi hình' : 'stream'
  const title = active ? `Dừng ${noun}` : st.status === 'stopping' ? 'Đang dừng…' : st.status === 'error' ? `Thử ${noun} lại` : `Bắt đầu ${noun}`

  return (
    <div className="relative">
      <button
        className={`btn min-w-[104px] ${TONE_CLASS[tone]}`}
        aria-pressed={active}
        aria-label={title}
        title={title}
        disabled={st.status === 'stopping'}
        onClick={onClick}
      >
        {tone === 'live' ? (
          kind === 'stream' ? (
            <span className="h-2 w-2 rounded-full bg-white motion-safe:animate-pulse" aria-hidden />
          ) : (
            <Square size={11} fill="currentColor" aria-hidden />
          )
        ) : tone === 'connecting' || tone === 'stopping' ? (
          <Loader2 size={13} className="motion-safe:animate-spin" aria-hidden />
        ) : tone === 'error' ? (
          <AlertTriangle size={13} aria-hidden />
        ) : (
          idleIcon
        )}
        <span>{outputLabel(kind, st.status)}</span>
        {active && <span className="tabular-nums">{formatElapsed(elapsed)}</span>}
      </button>
      {st.status === 'error' && !popover && (
        <button
          className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-program ring-2 ring-panel"
          aria-label={`Xem chi tiết lỗi ${noun}`}
          title="Xem chi tiết lỗi"
          onClick={() => setPopover(true)}
        />
      )}
      {popover && st.status === 'error' && <ErrorPopover kind={kind} onClose={() => setPopover(false)} onRetry={() => void start()} />}
    </div>
  )
}
