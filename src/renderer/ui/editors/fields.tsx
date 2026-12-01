import type { ReactNode } from 'react'

/** Props chung của mọi editor: `patch` ghép một phần vào cấu hình input (dispatch updateInput). */
export interface EditorProps<T> {
  input: T
  patch: (p: Partial<T>) => void
}

/** Mở hộp thoại chọn tệp; trả về danh sách đường dẫn (rỗng nếu huỷ). */
export type PickFiles = (kind: 'image' | 'video' | 'audio') => Promise<string[]>

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input type="color" className="h-8 w-10 cursor-pointer rounded border border-line bg-bg p-0.5" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input className="field" value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} aria-label={`${label} (mã hex)`} />
      </div>
    </Field>
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  )
}

export function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          className="field tabular-nums"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = e.target.valueAsNumber
            if (Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)))
          }}
        />
        {suffix && <span className="shrink-0 text-[12px] text-mute">{suffix}</span>}
      </div>
    </Field>
  )
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  format
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step: number
  format?: (v: number) => string
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
        <span className="w-12 shrink-0 text-right text-[12px] tabular-nums text-mute">{format ? format(value) : value}</span>
      </div>
    </Field>
  )
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}
