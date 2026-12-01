import { ArrowLeftToLine, ArrowRightToLine, Eraser, FastForward, Pause, Play, Rewind, SkipBack, StepBack, StepForward } from 'lucide-react'
import { useRef } from 'react'
import { formatClock, normalizeWindow } from '@shared/timeline'
import { readTimeline, seekBy, seekTo, stepFrame } from '../../engine/timelineControl'
import { useStore } from '../../store/useStore'
import { SeekBar, type SeekTone } from '../SeekBar'
import { useTimelineFrames } from '../useTimelineFrames'

interface Timed {
  id: string
  kind: string
  playing: boolean
  inSec?: number
  outSec?: number
}

const SKIP = 10

/**
 * Timeline lớn trong hộp thuộc tính của video / danh sách / tệp âm thanh: thanh tua, giờ hiện tại / tổng,
 * Phát/Tạm dừng, về đầu, ±10 giây, ±1 khung hình, Điểm vào / Điểm ra (video và âm thanh; danh sách không có).
 */
export function MediaTimeline({ input, patch, showPlay = true }: { input: Timed; patch: (p: Record<string, unknown>) => void; showPlay?: boolean }) {
  const isProgram = useStore((s) => s.production.programId === input.id)
  const isPreview = useStore((s) => s.production.previewId === input.id)
  const tone: SeekTone = isProgram ? 'program' : isPreview ? 'preview' : 'idle'
  const cur = useRef<HTMLSpanElement>(null)
  const tot = useRef<HTMLSpanElement>(null)
  const item = useRef<HTMLSpanElement>(null)
  const last = useRef({ cur: '', tot: '', item: '' })
  const windowed = input.kind === 'video' || input.kind === 'audioFile'
  const frames = input.kind !== 'audioFile'
  const inSec = input.inSec ?? 0
  const outSec = input.outSec ?? 0

  useTimelineFrames(input.id, (info) => {
    const l = last.current
    const c = formatClock(info?.position ?? 0)
    const t = formatClock(info?.duration ?? 0)
    const i = info?.itemCount ? `Mục ${(info.itemIndex ?? 0) + 1}/${info.itemCount}` : ''
    if (c !== l.cur && cur.current) cur.current.textContent = l.cur = c
    if (t !== l.tot && tot.current) tot.current.textContent = l.tot = t
    if (i !== l.item && item.current) item.current.textContent = l.item = i
  })

  const markIn = (): void => {
    const tl = readTimeline(input.id)
    if (!tl) return
    const w = normalizeWindow(tl.position, outSec)
    patch({ inSec: w.inSec, outSec: w.outSec })
  }
  const markOut = (): void => {
    const tl = readTimeline(input.id)
    if (!tl) return
    const w = normalizeWindow(inSec, tl.position)
    if (w.outSec > 0) patch({ outSec: w.outSec })
  }
  const btn = 'btn !px-2'

  return (
    <fieldset className="flex flex-col gap-2 rounded border border-line p-2" aria-label="Timeline">
      <legend className="px-1 text-[11px] text-mute">Timeline</legend>
      <SeekBar id={input.id} variant="editor" tone={tone} />
      <div className="flex items-center justify-between text-[12px] tabular-nums">
        <span ref={cur} className="font-semibold" title="Vị trí hiện tại">
          00:00
        </span>
        <span ref={item} className="text-mute" />
        <span ref={tot} className="text-mute" title="Tổng thời lượng">
          00:00
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button className={btn} onClick={() => seekTo(input.id, inSec, { fast: false })} title={inSec > 0 ? 'Về Điểm vào' : 'Về đầu'} aria-label="Về đầu">
          <SkipBack size={14} /> Về đầu
        </button>
        <button className={btn} onClick={() => seekBy(input.id, -SKIP)} title="Lùi 10 giây" aria-label="Lùi 10 giây">
          <Rewind size={14} /> 10 s
        </button>
        {frames && (
          <button className={btn} onClick={() => stepFrame(input.id, -1)} title="Lùi 1 khung hình" aria-label="Lùi 1 khung hình">
            <StepBack size={14} />
          </button>
        )}
        {showPlay && (
          <button className="btn btn-accent !px-3" onClick={() => patch({ playing: !input.playing })} title={input.playing ? 'Tạm dừng' : 'Phát'}>
            {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
          </button>
        )}
        {frames && (
          <button className={btn} onClick={() => stepFrame(input.id, 1)} title="Tới 1 khung hình" aria-label="Tới 1 khung hình">
            <StepForward size={14} />
          </button>
        )}
        <button className={btn} onClick={() => seekBy(input.id, SKIP)} title="Tới 10 giây" aria-label="Tới 10 giây">
          10 s <FastForward size={14} />
        </button>
      </div>
      {windowed && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
          <button className={btn} onClick={markIn} title="Đặt Điểm vào tại vị trí hiện tại">
            <ArrowRightToLine size={14} /> Điểm vào
          </button>
          <button className={btn} onClick={markOut} title="Đặt Điểm ra tại vị trí hiện tại">
            <ArrowLeftToLine size={14} /> Điểm ra
          </button>
          <button className={btn} disabled={inSec === 0 && outSec === 0} onClick={() => patch({ inSec: 0, outSec: 0 })} title="Xoá Điểm vào / Điểm ra">
            <Eraser size={14} /> Xoá
          </button>
          <span className="ml-auto text-[12px] tabular-nums text-mute" aria-live="polite">
            Vào {inSec > 0 ? formatClock(inSec) : '—'} · Ra {outSec > 0 ? formatClock(outSec) : '—'}
          </span>
          <p className="basis-full text-[11px] text-mute">Chỉ phát đoạn giữa Điểm vào và Điểm ra: Phát lại bắt đầu từ Điểm vào; tới Điểm ra thì dừng, hoặc quay về Điểm vào nếu bật Lặp lại.</p>
        </div>
      )}
    </fieldset>
  )
}
