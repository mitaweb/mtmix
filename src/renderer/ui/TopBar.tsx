import { FolderOpen, Save, SaveAll, Settings } from 'lucide-react'
import { hasPendingUpdate, useUpdater } from '../store/updater'
import { useStore } from '../store/useStore'

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#6366F1" />
      <rect x="5" y="6" width="9" height="9" rx="1.5" fill="#0B0D12" opacity="0.55" />
      <rect x="10" y="9" width="9" height="9" rx="1.5" fill="#fff" />
    </svg>
  )
}

export function TopBar() {
  const projectPath = useStore((s) => s.projectPath)
  const dirty = useStore((s) => s.dirty)
  const saveProject = useStore((s) => s.saveProject)
  const openProject = useStore((s) => s.openProject)
  const setSettingsOpen = useStore((s) => s.setSettingsOpen)
  const pendingUpdate = useUpdater((s) => hasPendingUpdate(s.state))
  const name = projectPath ? (projectPath.split(/[\\/]/).pop() ?? projectPath) : 'Dự án chưa đặt tên'

  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <div className="flex items-center gap-2">
        <Logo />
        <span className="text-[14px] font-bold tracking-tight">MTMix</span>
      </div>
      <div className="mx-2 h-5 w-px bg-line" />
      <button className="btn" onClick={() => void openProject()} title="Mở dự án (Ctrl+O)" aria-label="Mở dự án">
        <FolderOpen size={14} /> Mở
      </button>
      <button className="btn" onClick={() => void saveProject(false)} title="Lưu dự án (Ctrl+S)" aria-label="Lưu dự án">
        <Save size={14} /> Lưu
      </button>
      <button className="btn" onClick={() => void saveProject(true)} title="Lưu thành… (Ctrl+Shift+S)" aria-label="Lưu dự án thành tệp mới">
        <SaveAll size={14} /> Lưu thành…
      </button>
      <span className="ml-2 truncate text-[12px] text-mute" title={projectPath ?? undefined}>
        {name}
        {dirty && (
          <span className="ml-1 text-warn" title="Có thay đổi chưa lưu" aria-label="Có thay đổi chưa lưu">
            ●
          </span>
        )}
      </span>
      <div className="flex-1" />
      <button className="btn relative" onClick={() => setSettingsOpen(true)} title={pendingUpdate ? 'Cài đặt — có bản cập nhật mới' : 'Cài đặt'} aria-label={pendingUpdate ? 'Mở cài đặt (có bản cập nhật mới)' : 'Mở cài đặt'}>
        <Settings size={14} /> Cài đặt
        {pendingUpdate && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel bg-accent" data-testid="update-badge" />}
      </button>
    </header>
  )
}
