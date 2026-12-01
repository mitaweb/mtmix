import type { ColorBarsInput } from '@shared/inputKinds2'
import { Check, type EditorProps } from './fields'

/** Sọc màu SMPTE HD. */
export function ColorBarsEditor({ input, patch }: EditorProps<ColorBarsInput>) {
  return (
    <div className="flex flex-col gap-2">
      <Check label="Phát tone 1 kHz (-20 dBFS)" checked={input.tone} onChange={(tone) => patch({ tone })} />
      <p className="text-[11px] text-mute">Dùng để căn chỉnh màn hình và mức âm thanh. Tone đi qua bộ trộn âm thanh như mọi input khác.</p>
    </div>
  )
}
