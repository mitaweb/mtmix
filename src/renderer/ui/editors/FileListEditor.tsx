import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { baseName } from './fields'

/** Danh sách tệp có thể thêm / xoá / đổi thứ tự (dùng cho Danh sách phát, Ảnh trình chiếu, Chuỗi ảnh). */
export function FileListEditor({
  paths,
  onChange,
  onAdd,
  extraAction,
  addLabel = 'Thêm tệp…',
  current,
  onJump
}: {
  paths: string[]
  onChange: (paths: string[]) => void
  onAdd: () => void | Promise<void>
  /** Nút thêm thứ hai (vd. thư mục, tệp âm thanh). */
  extraAction?: { label: string; title: string; icon: ReactNode; onClick: () => void | Promise<void> }
  addLabel?: string
  /** Mục đang phát để tô sáng. */
  current?: number
  /** Có hàm này thì bấm vào tên mục sẽ nhảy tới mục đó. */
  onJump?: (index: number) => void
}) {
  const move = (i: number, d: number): void => {
    const j = i + d
    if (j < 0 || j >= paths.length) return
    const next = paths.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label !mb-0">Danh sách ({paths.length})</span>
        <div className="flex gap-1.5">
          <button type="button" className="btn" onClick={() => void onAdd()} title={addLabel}>
            <Plus size={13} /> {addLabel}
          </button>
          {extraAction && (
            <button type="button" className="btn" onClick={() => void extraAction.onClick()} title={extraAction.title}>
              {extraAction.icon} {extraAction.label}
            </button>
          )}
          <button type="button" className="btn btn-danger" disabled={paths.length === 0} onClick={() => onChange([])} title="Xoá hết danh sách" aria-label="Xoá hết danh sách">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      {paths.length === 0 ? (
        <p className="rounded border border-dashed border-line p-3 text-center text-[12px] text-mute">Chưa có tệp nào.</p>
      ) : (
        <ul className="max-h-48 overflow-y-auto rounded border border-line">
          {paths.map((p, i) => (
            <li key={`${i}-${p}`} className={`flex items-center gap-1 border-b border-line px-1.5 py-1 last:border-b-0 ${current === i ? 'bg-panel2' : ''}`}>
              <span className="w-6 shrink-0 text-right text-[11px] tabular-nums text-mute">{i + 1}</span>
              {onJump ? (
                <button type="button" className="min-w-0 flex-1 truncate text-left text-[12px] hover:text-accent" title={`Phát: ${p}`} onClick={() => onJump(i)}>
                  {baseName(p)}
                </button>
              ) : (
                <span className="min-w-0 flex-1 truncate text-[12px]" title={p}>
                  {baseName(p)}
                </span>
              )}
              <button type="button" className="btn !min-h-6 !px-1" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Đưa mục ${i + 1} lên`} title="Lên">
                <ArrowUp size={12} />
              </button>
              <button type="button" className="btn !min-h-6 !px-1" disabled={i === paths.length - 1} onClick={() => move(i, 1)} aria-label={`Đưa mục ${i + 1} xuống`} title="Xuống">
                <ArrowDown size={12} />
              </button>
              <button type="button" className="btn btn-danger !min-h-6 !px-1" onClick={() => onChange(paths.filter((_, k) => k !== i))} aria-label={`Xoá mục ${i + 1}`} title="Xoá">
                <Trash2 size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
