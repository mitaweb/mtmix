import { ChevronLeft, ChevronRight, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { InputConfig, ScreenSourceInfo, TitleLayout } from '@shared/types'
import { isExtraConfig } from '../engine/sources/extra'
import { isRemoteInputConfig } from '@shared/remoteInputs'
import { api } from '../bridge'
import { useStore } from '../store/useStore'
import { ExtraInputEditor } from './editors'
import { RemoteInputFields } from './editors/remote/RemoteInputFields'
import { PlaybackOptions } from './editors/PlaybackOptions'
import { Modal } from './Modal'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input type="color" className="h-8 w-10 cursor-pointer rounded border border-line bg-bg p-0.5" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input className="field" value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} aria-label={`${label} (mã hex)`} />
      </div>
    </Field>
  )
}

function CameraFields({ input, patch }: { input: Extract<InputConfig, { kind: 'camera' }>; patch: (p: Partial<InputConfig>) => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [note, setNote] = useState('')

  const refresh = useCallback(async () => {
    try {
      // Cần một lần xin quyền thì nhãn thiết bị mới hiện.
      const s = await navigator.mediaDevices.getUserMedia({ video: true })
      s.getTracks().forEach((t) => t.stop())
    } catch {
      setNote('Chưa cấp quyền camera hoặc không có camera.')
    }
    setDevices(await navigator.mediaDevices.enumerateDevices())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const video = devices.filter((d) => d.kind === 'videoinput')
  const audio = devices.filter((d) => d.kind === 'audioinput')
  return (
    <>
      <Field label="Thiết bị hình">
        <select className="field" value={input.videoDeviceId ?? ''} onChange={(e) => patch({ videoDeviceId: e.target.value || null })}>
          <option value="">Mặc định</option>
          {video.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Camera ${i + 1}`}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Thiết bị tiếng (dùng ở bộ trộn âm thanh)">
        <select className="field" value={input.audioDeviceId ?? ''} onChange={(e) => patch({ audioDeviceId: e.target.value || null })}>
          <option value="">Không dùng</option>
          {audio.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Micro ${i + 1}`}
            </option>
          ))}
        </select>
      </Field>
      {note && <p className="text-[12px] text-warn">{note}</p>}
    </>
  )
}

function ScreenFields({ input, patch }: { input: Extract<InputConfig, { kind: 'screen' }>; patch: (p: Partial<InputConfig>) => void }) {
  const [sources, setSources] = useState<ScreenSourceInfo[]>([])
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setSources(await api.listScreenSources())
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0">Chọn màn hình / cửa sổ</span>
        <button className="btn" onClick={() => void refresh()} aria-label="Làm mới danh sách" title="Làm mới">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Làm mới
        </button>
      </div>
      {sources.length === 0 && !loading && <p className="text-[12px] text-mute">Không tìm thấy nguồn nào.</p>}
      <ul className="grid grid-cols-3 gap-2">
        {sources.map((s) => (
          <li key={s.id}>
            <button
              aria-pressed={input.sourceId === s.id}
              className={`w-full rounded border p-1 text-left hover:bg-panel2 ${input.sourceId === s.id ? 'border-accent bg-panel2' : 'border-line'}`}
              onClick={() => patch({ sourceId: s.id, sourceName: s.name })}
            >
              {s.thumbnail ? <img src={s.thumbnail} alt="" className="aspect-video w-full rounded-[3px] bg-black object-cover" /> : <div className="aspect-video w-full bg-black" />}
              <span className="mt-1 block truncate text-[11px]" title={s.name}>
                {s.name}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function InputEditor() {
  const editingId = useStore((s) => s.editingId)
  const input = useStore((s) => s.production.inputs.find((i) => i.id === s.editingId))
  const index = useStore((s) => s.production.inputs.findIndex((i) => i.id === s.editingId))
  const count = useStore((s) => s.production.inputs.length)
  const inputList = useStore((s) => s.production.inputs)
  const dispatch = useStore((s) => s.dispatch)
  const setEditing = useStore((s) => s.setEditing)
  const close = useCallback(() => setEditing(null), [setEditing])

  if (!editingId || !input) return null
  const patch = (p: Partial<InputConfig>): void => dispatch({ type: 'updateInput', id: input.id, patch: p })

  const pickFile = async (kind: 'image' | 'video'): Promise<void> => {
    const [path] = await api.openMediaFiles(kind)
    if (path) patch({ path })
  }

  return (
    <Modal
      title={`Thuộc tính input ${index + 1}`}
      onClose={close}
      footer={
        <>
          <button className="btn" disabled={index <= 0} aria-label="Dịch input sang trái" title="Dịch sang trái" onClick={() => dispatch({ type: 'reorderInput', id: input.id, toIndex: index - 1 })}>
            <ChevronLeft size={14} /> Trái
          </button>
          <button className="btn" disabled={index >= count - 1} aria-label="Dịch input sang phải" title="Dịch sang phải" onClick={() => dispatch({ type: 'reorderInput', id: input.id, toIndex: index + 1 })}>
            Phải <ChevronRight size={14} />
          </button>
          <div className="flex-1" />
          <button className="btn btn-accent" onClick={close}>
            Xong
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tên">
          <input className="field" value={input.name} onChange={(e) => dispatch({ type: 'updateInput', id: input.id, patch: { name: e.target.value } })} onBlur={(e) => e.target.value.trim() === '' && dispatch({ type: 'renameInput', id: input.id, name: 'Input' })} />
        </Field>

        {input.kind === 'color' && <ColorField label="Màu" value={input.color} onChange={(color) => patch({ color })} />}

        {(input.kind === 'image' || input.kind === 'video') && (
          <Field label="Tệp">
            <div className="flex gap-2">
              <input className="field" readOnly value={input.path} title={input.path} />
              <button type="button" className="btn shrink-0" onClick={() => void pickFile(input.kind as 'image' | 'video')}>
                Đổi tệp…
              </button>
            </div>
          </Field>
        )}

        {input.kind === 'video' && (
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn" onClick={() => patch({ playing: !input.playing })}>
              {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
            </button>
            <button className="btn" onClick={() => dispatch({ type: 'restartVideo', id: input.id })}>
              <RotateCcw size={14} /> Phát lại
            </button>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={input.loop} onChange={(e) => patch({ loop: e.target.checked })} /> Lặp lại
            </label>
          </div>
        )}
        {input.kind === 'video' && <PlaybackOptions input={input} patch={patch} />}

        {input.kind === 'title' && (
          <>
            <Field label="Tiêu đề">
              <input className="field" value={input.title} onChange={(e) => patch({ title: e.target.value })} />
            </Field>
            <Field label="Phụ đề">
              <input className="field" value={input.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} />
            </Field>
            <Field label="Kiểu hiển thị">
              <select className="field" value={input.layout} onChange={(e) => patch({ layout: e.target.value as TitleLayout })}>
                <option value="lower-third">Lower-third (thanh phía dưới)</option>
                <option value="center">Giữa màn hình (toàn khung)</option>
              </select>
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <ColorField label="Màu chữ" value={input.textColor} onChange={(textColor) => patch({ textColor })} />
              <ColorField label="Màu nhấn" value={input.accentColor} onChange={(accentColor) => patch({ accentColor })} />
              <ColorField label="Màu nền" value={input.backgroundColor} onChange={(backgroundColor) => patch({ backgroundColor })} />
            </div>
          </>
        )}

        {isExtraConfig(input) && (
          <ExtraInputEditor
            input={input}
            patch={patch as (p: Record<string, unknown>) => void}
            pickFiles={(k) => api.openMediaFiles(k)}
            pickFolder={() => api.pickImageFolder()}
            inputs={inputList.map((i) => ({ id: i.id, name: i.name }))}
          />
        )}
        {isRemoteInputConfig(input) && <RemoteInputFields input={input} patch={patch as (p: Partial<typeof input>) => void} />}

        {input.kind === 'camera' && <CameraFields input={input} patch={patch} />}
        {input.kind === 'screen' && <ScreenFields input={input} patch={patch} />}

        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={input.audio.followVideo}
            onChange={(e) => patch({ audio: { ...input.audio, followVideo: e.target.checked } })}
          />
          Âm thanh theo hình (chỉ nghe khi input ở Program)
        </label>
      </div>
    </Modal>
  )
}
