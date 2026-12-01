import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PowerPointInput } from '@shared/remoteInputs'
import { loadSlides } from '../../../engine/sources/remote/pptCache'
import { remoteApi } from '../../../engine/sources/remote/remoteApi'
import { clampSlide, jumpSlide, nextSlide, prevSlide } from '../../../engine/sources/remote/slides'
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

export function PowerPointFields({ input, patch }: { input: PowerPointInput; patch: Patch }) {
  const api = remoteApi()
  const { loading, count, error } = useSlideCount(input.path)
  const current = clampSlide(input.slide, count)
  const go = (slide: number): void => patch({ slide })
  const disabled = count === 0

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
      <p className="text-[12px] text-mute">Chỉ hiển thị slide tĩnh (không có hiệu ứng/video trong slide). Cần cài Microsoft PowerPoint trên máy.</p>
    </>
  )
}
