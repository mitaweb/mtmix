import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { clampSeek, formatClock, formatSpoken, pointerToTime, timeToFraction } from '@shared/timeline'
import type { TimelineInfo } from '../engine/sources/types'
import { readTimeline, seekTo } from '../engine/timelineControl'
import { useTimelineFrames } from './useTimelineFrames'

export type SeekTone = 'program' | 'preview' | 'idle'

const FILL: Record<SeekTone, string> = { program: 'bg-program', preview: 'bg-preview', idle: 'bg-accent' }
const KEY_STEP = 5

interface Props {
  id: string
  /** tile: đường mỏng nằm trong thumbnail (nở ra khi rê chuột); editor: thanh lớn. */
  variant: 'tile' | 'editor'
  tone: SeekTone
  /** Khi đang kéo: báo cho ô input để tắt kéo-thả sắp xếp. */
  onDragging?: (dragging: boolean) => void
  /** Tile: nhãn "mục · đã phát / tổng" ở góc trên trong thumbnail. */
  showLabel?: boolean
}

/**
 * Thanh tua kiểu slider (role="slider"). Vị trí đọc từ source mỗi khung hình và ghi thẳng vào DOM;
 * tua gọi thẳng source.seek (kéo: fast, thả: chính xác). Không đụng store.
 */
export function SeekBar({ id, variant, tone, onDragging, showLabel }: Props) {
  const tile = variant === 'tile'
  const root = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const markIn = useRef<HTMLDivElement>(null)
  const markOut = useRef<HTMLDivElement>(null)
  const drag = useRef<{ t: number } | null>(null)
  const last = useRef({ frac: -1, sec: -1, dur: -1, text: '', inSec: -1, outSec: -1 })
  const [hot, setHot] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dragging, setDragging] = useState(false)
  const active = hot || focused || dragging

  const timeAt = (clientX: number, dur: number): number => {
    const r = root.current!.getBoundingClientRect()
    return pointerToTime(clientX, r.left, r.width, dur)
  }

  const showTip = (clientX: number, t: number): void => {
    const el = tip.current
    const r = root.current?.getBoundingClientRect()
    if (!el || !r) return
    el.textContent = formatClock(t)
    const x = Math.min(Math.max(clientX - r.left, 22), Math.max(22, r.width - 22))
    el.style.transform = `translateX(${x}px) translateX(-50%)`
    el.style.opacity = '1'
  }
  const hideTip = (): void => {
    if (tip.current) tip.current.style.opacity = '0'
  }

  useTimelineFrames(id, (info: TimelineInfo | null) => {
    const l = last.current
    const dur = info?.duration ?? 0
    const pos = drag.current ? drag.current.t : (info?.position ?? 0)
    const frac = timeToFraction(pos, dur)
    if (fill.current && Math.abs(frac - l.frac) > 1e-5) {
      fill.current.style.transform = `scaleX(${frac})`
      if (thumb.current) thumb.current.style.left = `${frac * 100}%`
      l.frac = frac
    }
    const sec = Math.floor(pos)
    const text = info ? `${info.itemCount ? `${(info.itemIndex ?? 0) + 1}/${info.itemCount} · ` : ''}${formatClock(pos)} / ${formatClock(dur)}` : ''
    if (sec !== l.sec || dur !== l.dur || text !== l.text) {
      const r = root.current
      if (r) {
        if (dur !== l.dur) r.setAttribute('aria-valuemax', String(Math.floor(dur)))
        r.setAttribute('aria-valuenow', String(sec))
        r.setAttribute('aria-valuetext', `${formatSpoken(sec)} trên ${formatSpoken(dur)}`)
      }
      if (label.current && text !== l.text) label.current.textContent = text
      l.sec = sec
      l.dur = dur
      l.text = text
    }
    const inSec = info?.inSec ?? 0
    const outSec = info?.outSec ?? 0
    if (inSec !== l.inSec || outSec !== l.outSec || dur !== l.dur) {
      const place = (el: HTMLDivElement | null, s: number): void => {
        if (!el) return
        el.style.display = s > 0 && dur > 0 ? 'block' : 'none'
        el.style.left = `${timeToFraction(s, dur) * 100}%`
      }
      place(markIn.current, inSec)
      place(markOut.current, outSec)
      l.inSec = inSec
      l.outSec = outSec
    }
  })

  const down = (e: PointerEvent<HTMLDivElement>): void => {
    e.stopPropagation()
    if (e.button !== 0) return
    const dur = readTimeline(id)?.duration ?? 0
    if (dur <= 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const t = timeAt(e.clientX, dur)
    drag.current = { t }
    setDragging(true)
    onDragging?.(true)
    seekTo(id, t, { fast: true })
    showTip(e.clientX, t)
  }
  const move = (e: PointerEvent<HTMLDivElement>): void => {
    const dur = readTimeline(id)?.duration ?? 0
    if (dur <= 0) return
    const t = timeAt(e.clientX, dur)
    if (drag.current) {
      drag.current.t = t
      seekTo(id, t, { fast: true })
    }
    showTip(e.clientX, t)
  }
  const up = (e: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    const dur = readTimeline(id)?.duration ?? 0
    const t = dur > 0 ? timeAt(e.clientX, dur) : d.t
    seekTo(id, t, { fast: false }) // thả: tua chính xác
    drag.current = null
    setDragging(false)
    onDragging?.(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!hot) hideTip()
  }
  const cancel = (): void => {
    if (!drag.current) return
    drag.current = null
    setDragging(false)
    onDragging?.(false)
  }

  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    const tl = readTimeline(id)
    if (!tl) return
    let t: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = tl.position + KEY_STEP
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = tl.position - KEY_STEP
    else if (e.key === 'Home') t = 0
    else if (e.key === 'End') t = tl.duration
    if (t === null) return
    e.preventDefault()
    e.stopPropagation()
    seekTo(id, clampSeek(t, tl.duration, e.key === 'End'))
  }

  const trackH = tile ? 'h-[9px]' : 'h-[10px]'
  // Tile: mặc định đường 3 px (9 px * 0.34), nở thành 9 px khi hover / focus / kéo.
  const trackScale = tile && !active ? 'scaleY(0.34)' : 'scaleY(1)'

  return (
    <>
      {tile && showLabel && (
        <span
          ref={label}
          aria-hidden="true"
          className="pointer-events-none absolute left-9 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white"
        />
      )}
      <div
        ref={root}
        role="slider"
        tabIndex={0}
        aria-label="Thanh thời gian"
        aria-valuemin={0}
        aria-valuemax={0}
        aria-valuenow={0}
        aria-valuetext="Chưa có thời lượng"
        data-seekbar={id}
        data-active={active ? 'true' : 'false'}
        draggable={false}
        className={`peer/seek touch-none select-none outline-none ${
          tile ? 'absolute inset-x-0 bottom-0 z-10 h-3 cursor-pointer' : 'relative h-7 w-full cursor-pointer rounded bg-black/40'
        } ${tile ? '' : 'focus-visible:ring-2 focus-visible:ring-white/80'}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onPointerEnter={() => setHot(true)}
        onPointerLeave={() => {
          setHot(false)
          if (!drag.current) hideTip()
        }}
        onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
        onKeyDown={key}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {tile && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-150"
            style={{ opacity: active ? 1 : 0 }}
          />
        )}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 ${tile ? 'bottom-0' : 'bottom-[9px]'} origin-bottom bg-white/25 transition-transform duration-150 ease-out ${trackH} ${tile ? '' : 'rounded'} ${
            focused && tile ? 'outline outline-1 outline-white' : ''
          }`}
          style={{ transform: tile ? trackScale : undefined }}
        >
          <div ref={fill} className={`absolute inset-0 origin-left ${FILL[tone]}`} style={{ transform: 'scaleX(0)' }} />
          <div ref={markIn} className="absolute inset-y-0 hidden w-[2px] -translate-x-1/2 bg-warn" title="Điểm vào" />
          <div ref={markOut} className="absolute inset-y-0 hidden w-[2px] -translate-x-1/2 bg-warn" title="Điểm ra" />
        </div>
        <div
          ref={thumb}
          aria-hidden="true"
          className={`pointer-events-none absolute -translate-x-1/2 rounded-full bg-white shadow transition-opacity duration-150 ${
            tile ? 'bottom-[1px] h-[7px] w-[7px]' : 'bottom-[8px] h-3 w-3'
          }`}
          style={{ left: '0%', opacity: tile ? (active ? 1 : 0) : 1 }}
        />
        <div
          ref={tip}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full left-0 mb-1 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white transition-opacity duration-100"
          style={{ opacity: 0 }}
        />
      </div>
    </>
  )
}
