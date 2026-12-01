import { ChevronLeft, ChevronRight, Play, Square } from 'lucide-react'
import { useState } from 'react'
import { canNext, canPrev, isShowActive, slideCounter } from '@shared/pptLive'
import type { PowerPointInput } from '@shared/remoteInputs'
import { pptLiveEnd, pptLiveSend, pptLiveStart } from '../engine/sources/remote/pptLiveBus'
import { usePptLive } from './usePptLive'

/** Hàng điều khiển trên ô input PowerPoint trực tiếp: Trình chiếu / Kết thúc, Trước, Sau, "slide 3 / 12". */
export function PptLiveBar({ input, isProgram, num }: { input: PowerPointInput; isProgram: boolean; num: number }) {
  const st = usePptLive(input.id)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = isShowActive(st)
  const opening = starting || st?.state === 'opening'
  const btn = 'btn !min-h-[26px] !px-1.5'
  const shownError = error ?? (st?.error && !active ? st.error : null)

  const start = async (): Promise<void> => {
    setStarting(true)
    setError(null)
    const err = await pptLiveStart(input.id, input.path)
    setStarting(false)
    if (err) setError(err)
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1" role="group" aria-label={`Điều khiển PowerPoint input ${num}`}>
        {active ? (
          <button className={`${btn} btn-danger`} aria-label={`Kết thúc trình chiếu input ${num}`} title="Kết thúc trình chiếu" onClick={() => pptLiveEnd(input.id)}>
            <Square size={13} /> <span className="text-[11px]">Kết thúc</span>
          </button>
        ) : (
          <button
            className={`${btn} btn-accent`}
            disabled={opening || !input.path}
            aria-label={`Trình chiếu input ${num}`}
            title={input.path ? 'Trình chiếu (giữ hiệu ứng)' : 'Chưa chọn tệp PowerPoint'}
            onClick={() => void start()}
          >
            <Play size={13} /> <span className="text-[11px]">{opening ? 'Đang mở…' : 'Trình chiếu'}</span>
          </button>
        )}
        <button className={btn} disabled={!canPrev(st)} aria-label={`Slide trước input ${num}`} title="Trước (PageUp)" onClick={() => pptLiveSend(input.id, { cmd: 'previous' })}>
          <ChevronLeft size={13} />
        </button>
        <button className={btn} disabled={!canNext(st)} aria-label={`Slide sau input ${num}`} title="Sau (PageDown)" onClick={() => pptLiveSend(input.id, { cmd: 'next' })}>
          <ChevronRight size={13} />
        </button>
        <span
          className={`ml-auto min-w-[44px] text-right text-[12px] font-semibold tabular-nums ${isProgram ? 'text-program' : 'text-mute'}`}
          aria-live="polite"
          title={st && st.clickCount > 0 ? `Hiệu ứng ${st.clickIndex}/${st.clickCount}` : 'Slide đang chiếu'}
        >
          {slideCounter(st)}
        </span>
      </div>
      {shownError && (
        <p role="alert" className="line-clamp-2 text-[10px] leading-tight text-warn" title={shownError}>
          {shownError}
        </p>
      )}
    </div>
  )
}
