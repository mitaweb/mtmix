import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { ShortcutsSettings } from './ShortcutsSettings'
import { UpdateSettings } from './UpdateSettings'
import { hasPendingUpdate, useUpdater } from '../store/updater'
import type { AppSettings } from '@shared/types'
import { api } from '../bridge'
import { useStore } from '../store/useStore'
import { Modal } from './Modal'

type TabId = 'general' | 'shortcuts' | 'update'
const TABS: ReadonlyArray<readonly [TabId, string]> = [
  ['general', 'Chung'],
  ['shortcuts', 'Phím tắt'],
  ['update', 'Cập nhật']
]

export function SettingsDialog() {
  const open = useStore((s) => s.settingsOpen)
  const settings = useStore((s) => s.settings)
  const setOpen = useStore((s) => s.setSettingsOpen)
  const update = useStore((s) => s.updateSettings)
  if (!open) return null
  return <Form initial={settings} onClose={() => setOpen(false)} onSave={update} />
}

function Form({ initial, onClose, onSave }: { initial: AppSettings; onClose: () => void; onSave: (p: Partial<AppSettings>) => Promise<void> }) {
  const [draft, setDraft] = useState(initial)
  const [showKey, setShowKey] = useState(false)
  const [tab, setTab] = useState<TabId>('general')
  const pendingUpdate = useUpdater((s) => hasPendingUpdate(s.state))
  const inputs = useStore((s) => s.production.inputs)
  const issues = useStore((s) => s.shortcutIssues)

  return (
    <Modal
      title="Cài đặt"
      width={tab === 'shortcuts' ? 'w-[980px]' : undefined}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Huỷ
          </button>
          <button
            className="btn btn-accent"
            onClick={async () => {
              await onSave(draft)
              onClose()
            }}
          >
            Lưu cài đặt
          </button>
        </>
      }
    >
      <div role="tablist" aria-label="Nhóm cài đặt" className="-mt-1 mb-3 flex gap-1 border-b border-line">
        {TABS.map(([id, text]) => (
          <button
            key={id}
            role="tab"
            id={`settings-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`settings-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={`-mb-px border-b-2 px-3 py-1.5 text-[12px] font-medium ${tab === id ? 'border-accent text-ink' : 'border-transparent text-mute hover:text-ink'}`}
            onClick={() => setTab(id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                const i = TABS.findIndex(([t]) => t === id)
                setTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0])
              }
            }}
          >
            {text}
            {id === 'update' && pendingUpdate && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" aria-label="Có bản mới" />}
          </button>
        ))}
      </div>
      {tab === 'shortcuts' && (
        <div role="tabpanel" id="settings-panel-shortcuts" aria-labelledby="settings-tab-shortcuts">
          <ShortcutsSettings bindings={draft.shortcuts} inputs={inputs} issues={issues} onChange={(shortcuts) => setDraft({ ...draft, shortcuts })} />
        </div>
      )}
      {tab === 'update' && (
        <div role="tabpanel" id="settings-panel-update" aria-labelledby="settings-tab-update">
          <UpdateSettings autoCheck={draft.autoCheckUpdates} onAutoCheck={(autoCheckUpdates) => setDraft({ ...draft, autoCheckUpdates })} />
        </div>
      )}
      <div role={tab === 'general' ? 'tabpanel' : undefined} id="settings-panel-general" aria-labelledby="settings-tab-general" className={`${tab === 'general' ? 'flex' : 'hidden'} flex-col gap-3`}>
        <label className="block">
          <span className="label">Đường dẫn ffmpeg (để trống = dùng ffmpeg đi kèm phần mềm)</span>
          <input className="field" value={draft.ffmpegPath} placeholder="Dùng ffmpeg đi kèm" spellCheck={false} onChange={(e) => setDraft({ ...draft, ffmpegPath: e.target.value })} />
        </label>
        <div>
          <span className="label">Thư mục lưu bản ghi (để trống = Videos/MTMix)</span>
          <div className="flex gap-2">
            <input className="field" value={draft.recordDir} aria-label="Thư mục lưu bản ghi" onChange={(e) => setDraft({ ...draft, recordDir: e.target.value })} />
            <button
              className="btn shrink-0"
              onClick={async () => {
                const dir = await api.chooseDirectory()
                if (dir) setDraft({ ...draft, recordDir: dir })
              }}
            >
              Chọn…
            </button>
          </div>
        </div>
        <label className="block">
          <span className="label">Mẫu tên file ghi hình (yyyy MM dd HH mm ss)</span>
          <input
            className="field"
            value={draft.recordPattern}
            placeholder="MTMix-yyyyMMdd-HHmmss"
            spellCheck={false}
            onChange={(e) => setDraft({ ...draft, recordPattern: e.target.value })}
          />
          <span className="mt-1 block text-[11px] text-mute">Đuôi .mp4 được thêm tự động.</span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={draft.autoOutputSecondary}
            onChange={(e) => setDraft({ ...draft, autoOutputSecondary: e.target.checked })}
          />
          <span>
            <span className="text-[12px] font-medium text-ink">Tự xuất Output ra màn hình 2 khi được cắm</span>
            <span className="mt-0.5 block text-[11px] text-mute">
              Cắm màn hình / máy chiếu là Program tự chiếu toàn màn hình; rút ra thì tự đóng. Windows phải ở chế độ Mở rộng (Win + P → Mở rộng).
            </span>
          </span>
        </label>
        <div className="flex items-start gap-2">
          <label className="flex flex-1 items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={draft.perfLog} onChange={(e) => setDraft({ ...draft, perfLog: e.target.checked })} />
            <span>
              <span className="text-[12px] font-medium text-ink">Ghi nhật ký hiệu năng</span>
              <span className="mt-0.5 block text-[11px] text-mute">
                Ghi nhịp frame, CPU, GPU và tiến trình nặng mỗi giây (rất nhẹ) vào Documents\MTMix\logs để tìm nguyên nhân giật. Gửi file này cho nhà phát triển khi cần.
              </span>
            </span>
          </label>
          <button type="button" className="btn shrink-0" onClick={() => void api.perf.openLogDir()}>
            Mở thư mục nhật ký
          </button>
        </div>
        <fieldset className="flex flex-col gap-3 rounded border border-line p-3">
          <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-mute">Stream RTMP</legend>
          <label className="block">
            <span className="label">URL máy chủ</span>
            <input className="field" value={draft.stream.url} onChange={(e) => setDraft({ ...draft, stream: { ...draft.stream, url: e.target.value } })} />
          </label>
          <label className="block">
            <span className="label">Stream key (lưu cục bộ, không ghi vào dự án)</span>
            <div className="flex gap-2">
              <input
                className="field"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={draft.stream.key}
                onChange={(e) => setDraft({ ...draft, stream: { ...draft.stream, key: e.target.value } })}
              />
              <button
                type="button"
                className="btn shrink-0"
                aria-pressed={showKey}
                aria-label={showKey ? 'Ẩn stream key' : 'Hiện stream key'}
                title={showKey ? 'Ẩn stream key' : 'Hiện stream key'}
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />} {showKey ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Bitrate video (kbps)</span>
              <input
                className="field"
                type="number"
                min={500}
                step={100}
                value={draft.stream.bitrateKbps}
                onChange={(e) => setDraft({ ...draft, stream: { ...draft.stream, bitrateKbps: Number(e.target.value) || 0 } })}
              />
            </label>
            <label className="block">
              <span className="label">Bitrate âm thanh (kbps)</span>
              <input
                className="field"
                type="number"
                min={64}
                step={32}
                value={draft.stream.audioKbps}
                onChange={(e) => setDraft({ ...draft, stream: { ...draft.stream, audioKbps: Number(e.target.value) || 0 } })}
              />
            </label>
          </div>
        </fieldset>
      </div>
    </Modal>
  )
}
