import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { AudioDeviceInput } from '@shared/inputKinds2'
import { Check, Field, type EditorProps } from './fields'

/** Thiết bị âm thanh (micro / line-in / audio capture card). Mặc định tắt mọi xử lý của trình duyệt. */
export function AudioDeviceEditor({ input, patch }: EditorProps<AudioDeviceInput>) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [note, setNote] = useState('')

  const refresh = useCallback(async () => {
    setNote('')
    try {
      // Cần một lần xin quyền thì nhãn thiết bị mới hiện.
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      s.getTracks().forEach((t) => t.stop())
    } catch {
      setNote('Chưa cấp quyền micro hoặc không có thiết bị âm thanh.')
    }
    setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'))
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <div className="flex flex-col gap-3">
      <Field label="Thiết bị âm thanh">
        <div className="flex gap-2">
          <select
            className="field"
            value={input.deviceId ?? ''}
            onChange={(e) => {
              const d = devices.find((x) => x.deviceId === e.target.value)
              patch({ deviceId: e.target.value || null, deviceLabel: d?.label ?? '' })
            }}
          >
            <option value="">Mặc định</option>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Thiết bị ${i + 1}`}
              </option>
            ))}
          </select>
          <button type="button" className="btn shrink-0" onClick={() => void refresh()} aria-label="Làm mới danh sách" title="Làm mới">
            <RefreshCw size={13} /> Làm mới
          </button>
        </div>
      </Field>
      <div className="flex flex-col gap-1">
        <span className="label !mb-0">Xử lý của trình duyệt (nên tắt khi dùng mixer)</span>
        <Check label="Khử vọng (echo cancellation)" checked={input.echoCancellation} onChange={(echoCancellation) => patch({ echoCancellation })} />
        <Check label="Khử ồn (noise suppression)" checked={input.noiseSuppression} onChange={(noiseSuppression) => patch({ noiseSuppression })} />
        <Check label="Tự chỉnh âm lượng (auto gain)" checked={input.autoGainControl} onChange={(autoGainControl) => patch({ autoGainControl })} />
      </div>
      <p className="text-[11px] text-mute">Đổi thiết bị hoặc tuỳ chọn sẽ mở lại thiết bị.</p>
      {note && <p className="text-[12px] text-warn">{note}</p>}
    </div>
  )
}
