import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MonitorOff, Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { canNext, canPrev, isShowActive, slideCounter } from '@shared/pptLive'
import { pptMode, type PowerPointInput, type PowerPointMode } from '@shared/remoteInputs'
import { pptLiveEnd, pptLiveSend, pptLiveStart } from '../../../engine/sources/remote/pptLiveBus'
import { loadSlides } from '../../../engine/sources/remote/pptCache'
import { remoteApi } from '../../../engine/sources/remote/remoteApi'
import { clampSlide, jumpSlide, nextSlide, prevSlide } from '../../../engine/sources/remote/slides'
import { usePptLive } from '../../usePptLive'
import { DeferredInput, Field } from './fields'

type Patch = (p: Partial<PowerPointInput>) => void

interface SlidesState {
  loading: boolean
  count: number
  error: string | null
}

function useSlideCount(path: string): SlidesState {
  const [state, setState] = useState<SlidesState>({ loading: !!path, count: 0, error: null })
  useEffect(() => {
    if (!path) return setState({ loading: false, count: 0, error: null })
    let live = true
    setState({ loading: true, count: 0, error: null })
    void loadSlides(path).then((r) => {
      if (live) setState({ loading: false, count: r.slides.length, error: r.ok ? null : (r.error ?? 'Không xuất được slide.') })
    })
    return () => {
      live = false
    }
  }, [path])
  return state
}

const MODES: Array<{ id: PowerPointMode; label: string }> = [
  { id: 'live', label: 'Trình chiếu trực tiếp (giữ hiệu ứng)' },
  { id: 'static', label: 'Ảnh tĩnh' }
]

export function PowerPointFields({ input, patch }: { input: PowerPointInput; patch: Patch }) {
  const api = remoteApi()
  const mode = pptMode(input)

  const pick = async (): Promise<void> => {
    const path = await api?.powerpoint.pick()
    if (path) patch({ path, slide: 0 })
  }

  return (
    <>
      <Field label="Tệp PowerPoint">
        <div className="flex gap-2">
          <input className="field" readOnly value={input.path} title={input.path} placeholder="Chưa chọn tệp" />
          <button type="button" className="btn shrink-0" disabled={!api} onClick={() => void pick()}>
            Chọn tệp…
          </button>
        </div>
      </Field>

      <Field label="Chế độ">
        <select className="field" value={mode} aria-label="Chế độ PowerPoint" onChange={(e) => patch({ mode: e.target.value as PowerPointMode })}>
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>

      {mode === 'live' ? <LivePowerPointFields input={input} /> : <StaticPowerPointFields input={input} patch={patch} />}
    </>
  )
}

function LivePowerPointFields({ input }: { input: PowerPointInput }) {
  const st = usePptLive(input.id)
  const active = isShowActive(st)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shownError = error ?? (st?.error && !active ? st.error : null)
  const count = st?.count ?? 0
  const titles = st?.titles ?? []
  const blank = st?.state === 'black'
  const opening = starting || st?.state === 'opening'

  const start = async (): Promise<void> => {
    setStarting(true)
    setError(null)
    const err = await pptLiveStart(input.id, input.path)
    setStarting(false)
    if (err) setError(err)
  }
  const send = pptLiveSend.bind(null, input.id)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Điều khiển trình chiếu">
        {active ? (
          <button type="button" className="btn btn-danger" onClick={() => pptLiveEnd(input.id)}>
            <Square size={14} /> Kết thúc
          </button>
        ) : (
          <button type="button" className="btn btn-accent" disabled={opening || !input.path} onClick={() => void start()}>
            <Play size={14} /> {opening ? 'Đang mở PowerPoint…' : 'Bắt đầu'}
          </button>
        )}
        <button type="button" className="btn" disabled={!active || !canPrev(st)} aria-label="Slide đầu" title="Slide đầu" onClick={() => send({ cmd: 'first' })}>
          <ChevronsLeft size={14} /> Đầu
        </button>
        <button type="button" className="btn" disabled={!canPrev(st)} aria-label="Slide trước" title="Trước (PageUp)" onClick={() => send({ cmd: 'previous' })}>
          <ChevronLeft size={14} /> Trước
        </button>
        <span className="min-w-[72px] text-center text-[13px] tabular-nums" aria-live="polite">
          {slideCounter(st)}
        </span>
        <button type="button" className="btn" disabled={!canNext(st)} aria-label="Slide sau" title="Sau (PageDown)" onClick={() => send({ cmd: 'next' })}>
          Sau <ChevronRight size={14} />
        </button>
        <button type="button" className="btn" disabled={!active || !canNext(st)} aria-label="Slide cuối" title="Slide cuối" onClick={() => send({ cmd: 'last' })}>
          Cuối <ChevronsRight size={14} />
        </button>
        <button type="button" className="btn" disabled={!active} aria-pressed={blank} title="Màn đen (B)" onClick={() => send({ cmd: blank ? 'resume' : 'black' })}>
          <MonitorOff size={14} /> Màn đen
        </button>
        <label className="ml-2 flex items-center gap-2 text-[13px]">
          Tới slide
          <div className="w-16">
            <DeferredInput
              type="number"
              min={1}
              max={Math.max(1, count)}
              value={String(st && st.slide > 0 ? st.slide : input.slide + 1)}
              onCommit={(v) => {
                const n = Math.max(1, Math.floor(Number(v) || 1))
                if (active) send({ cmd: 'goto', n })
                else void pptLiveStart(input.id, input.path, n).then((err) => err && setError(err))
              }}
              ariaLabel="Nhảy tới slide số"
            />
          </div>
        </label>
      </div>

      {titles.length > 0 && (
        <Field label="Danh sách slide">
          <select
            className="field"
            value={st && st.slide > 0 ? st.slide : ''}
            aria-label="Chọn slide để chiếu"
            disabled={!active}
            onChange={(e) => send({ cmd: 'goto', n: Number(e.target.value) })}
          >
            {!active && <option value="">Bấm Bắt đầu để chọn slide</option>}
            {titles.map((t, i) => (
              <option key={i} value={i + 1}>
                {i + 1}. {t || '(không có tiêu đề)'}
              </option>
            ))}
          </select>
        </Field>
      )}
      {active && (
        <Field label={`Ghi chú của người nói (slide ${st?.slide ?? ''})`}>
          <textarea className="field min-h-[72px] text-[12px]" readOnly value={st?.notes ?? ''} placeholder="Slide này không có ghi chú" aria-label="Ghi chú slide đang chiếu" />
        </Field>
      )}

      {shownError && (
        <p role="alert" className="flex gap-2 text-[12px] text-warn">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {shownError}
        </p>
      )}
      <p className="text-[12px] text-mute">
        PowerPoint chạy bài trình chiếu thật ở một cửa sổ nằm sau MTMix và MTMix quay lại cửa sổ đó, nên hiệu ứng, chuyển cảnh và video trong slide giữ nguyên. Bấm Sau (hoặc PageDown / → /
        clicker) để chạy từng bước hiệu ứng như khi chiếu bình thường. Mở dự án sẽ không tự chiếu. Chưa hỗ trợ âm thanh của slide (video nhúng) trong chế độ này. Cần cài Microsoft PowerPoint.
      </p>
    </>
  )
}

function StaticPowerPointFields({ input, patch }: { input: PowerPointInput; patch: Patch }) {
  const { loading, count, error } = useSlideCount(input.path)
  const current = clampSlide(input.slide, count)
  const go = (slide: number): void => patch({ slide })
  const disabled = count === 0

  return (
    <>
      {loading && <p className="text-[12px] text-mute">Đang xuất slide bằng PowerPoint… (lần đầu có thể mất vài giây)</p>}
      {error && (
        <p role="alert" className="flex gap-2 text-[12px] text-warn">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Điều hướng slide">
        <button type="button" className="btn" disabled={disabled || current === 0} aria-label="Slide đầu" title="Slide đầu" onClick={() => go(0)}>
          <ChevronsLeft size={14} />
        </button>
        <button type="button" className="btn" disabled={disabled || current === 0} aria-label="Slide trước" title="Slide trước" onClick={() => go(prevSlide(current, count))}>
          <ChevronLeft size={14} /> Trước
        </button>
        <span className="min-w-[72px] text-center text-[13px] tabular-nums" aria-live="polite">
          {count === 0 ? '– / –' : `${current + 1} / ${count}`}
        </span>
        <button type="button" className="btn" disabled={disabled || current >= count - 1} aria-label="Slide sau" title="Slide sau" onClick={() => go(nextSlide(current, count))}>
          Sau <ChevronRight size={14} />
        </button>
        <button type="button" className="btn" disabled={disabled || current >= count - 1} aria-label="Slide cuối" title="Slide cuối" onClick={() => go(count - 1)}>
          <ChevronsRight size={14} />
        </button>
        <label className="ml-2 flex items-center gap-2 text-[13px]">
          Tới slide
          <div className="w-16">
            <DeferredInput type="number" min={1} max={Math.max(1, count)} value={String(current + 1)} onCommit={(v) => go(jumpSlide(Number(v), count))} ariaLabel="Nhảy tới slide số" />
          </div>
        </label>
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={input.fadeMs > 0} onChange={(e) => patch({ fadeMs: e.target.checked ? 400 : 0 })} /> Crossfade khi đổi slide
        </label>
        {input.fadeMs > 0 && (
          <Field label="Thời gian crossfade (ms)">
            <DeferredInput type="number" min={50} max={3000} value={String(input.fadeMs)} onCommit={(v) => patch({ fadeMs: Math.min(3000, Math.max(50, Number(v) || 400)) })} ariaLabel="Thời gian crossfade" />
          </Field>
        )}
      </div>
      <p className="text-[12px] text-mute">Chế độ Ảnh tĩnh chỉ hiển thị slide tĩnh (không có hiệu ứng/video trong slide). Cần cài Microsoft PowerPoint trên máy.</p>
    </>
  )
}
