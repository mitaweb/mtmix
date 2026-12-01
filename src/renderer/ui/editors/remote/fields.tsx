import { useEffect, useState, type ReactNode } from 'react'

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-mute">{hint}</span>}
    </label>
  )
}

interface DeferredProps {
  value: string
  onCommit: (v: string) => void
  placeholder?: string
  type?: 'text' | 'password' | 'number'
  min?: number
  max?: number
  ariaLabel?: string
  multiline?: boolean
}

/**
 * Ô nhập chỉ áp giá trị khi rời ô / nhấn Enter. Cần cho các trường làm source phải tạo lại
 * (URL, cổng, khoá luồng…): tránh khởi động lại ffmpeg / trang web sau từng phím gõ.
 */
export function DeferredInput({ value, onCommit, placeholder, type = 'text', min, max, ariaLabel, multiline }: DeferredProps) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (): void => {
    if (draft !== value) onCommit(draft)
  }
  if (multiline) {
    return (
      <textarea
        className="field min-h-[72px] font-mono text-[12px]"
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
    )
  }
  return (
    <input
      className="field"
      type={type}
      min={min}
      max={max}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
      }}
    />
  )
}
