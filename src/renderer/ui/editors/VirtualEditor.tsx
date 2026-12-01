import { FlipHorizontal2, FlipVertical2, RotateCcw } from 'lucide-react'
import type { VirtualInput } from '@shared/inputKinds2'
import { clampCrop } from '../../engine/sources/virtualCrop'
import { Field, SliderField, type EditorProps } from './fields'

const pct = (v: number): string => `${Math.round(v * 100)}%`

/** Input ảo: lấy hình từ input khác, có crop / zoom / pan / lật riêng. `inputs` = các input có thể chọn (đã loại chính nó). */
export function VirtualEditor({ input, patch, inputs }: EditorProps<VirtualInput> & { inputs: { id: string; name: string }[] }) {
  const setCrop = (c: Partial<VirtualInput['crop']>): void => patch({ crop: clampCrop({ ...input.crop, ...c }) })
  const cropLimit = (key: 'x' | 'y'): number => 1 - input.crop[key === 'x' ? 'w' : 'h']
  return (
    <div className="flex flex-col gap-3">
      <Field label="Input gốc">
        <select className="field" value={input.targetId ?? ''} onChange={(e) => patch({ targetId: e.target.value || null })}>
          <option value="">Chưa chọn</option>
          {inputs
            .filter((i) => i.id !== input.id)
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        <SliderField label="Cắt: trái" value={input.crop.x} min={0} max={cropLimit('x')} step={0.005} format={pct} onChange={(x) => setCrop({ x })} />
        <SliderField label="Cắt: trên" value={input.crop.y} min={0} max={cropLimit('y')} step={0.005} format={pct} onChange={(y) => setCrop({ y })} />
        <SliderField label="Cắt: rộng" value={input.crop.w} min={0.05} max={1} step={0.005} format={pct} onChange={(w) => setCrop({ w })} />
        <SliderField label="Cắt: cao" value={input.crop.h} min={0.05} max={1} step={0.005} format={pct} onChange={(h) => setCrop({ h })} />
      </div>
      <div className="grid grid-cols-3 gap-x-4">
        <SliderField label="Zoom" value={input.zoom} min={1} max={8} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(zoom) => patch({ zoom })} />
        <SliderField label="Pan ngang" value={input.panX} min={-1} max={1} step={0.02} format={(v) => v.toFixed(2)} onChange={(panX) => patch({ panX })} />
        <SliderField label="Pan dọc" value={input.panY} min={-1} max={1} step={0.02} format={(v) => v.toFixed(2)} onChange={(panY) => patch({ panY })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" aria-pressed={input.flipH} onClick={() => patch({ flipH: !input.flipH })} title="Lật ngang">
          <FlipHorizontal2 size={14} /> Lật ngang {input.flipH ? '(bật)' : ''}
        </button>
        <button className="btn" aria-pressed={input.flipV} onClick={() => patch({ flipV: !input.flipV })} title="Lật dọc">
          <FlipVertical2 size={14} /> Lật dọc {input.flipV ? '(bật)' : ''}
        </button>
        <button className="btn" onClick={() => patch({ crop: { x: 0, y: 0, w: 1, h: 1 }, zoom: 1, panX: 0, panY: 0, flipH: false, flipV: false })} title="Đặt lại crop, zoom, pan và lật">
          <RotateCcw size={14} /> Đặt lại
        </button>
      </div>
      <p className="text-[11px] text-mute">Input ảo không có âm thanh riêng. Không chọn input ảo khác trỏ ngược lại chính nó.</p>
    </div>
  )
}
