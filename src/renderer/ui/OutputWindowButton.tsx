import { useEffect, useRef, useState } from 'react'
import { ChevronUp, Monitor, MonitorUp, X } from 'lucide-react'
import type { DisplayInfo } from '@shared/types'
import { api } from '../bridge'
import { closeProgramOutput, onProgramOutputOpened, openProgramOutputOn, outputButtonAction, programOutput } from '../engine/output/programWindow'

export function OutputWindowButton() {
  const [open, setOpen] = useState(programOutput.isOpen)
  const [menu, setMenu] = useState(false)
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const offClosed = programOutput.onClosed(() => setOpen(false))
    // Mở từ phím tắt / tự động khi cắm màn 2 cũng phải sáng nút.
    const offOpened = onProgramOutputOpened(() => setOpen(true))
    setOpen(programOutput.isOpen)
    return () => {
      offClosed()
      offOpened()
    }
  }, [])

  // Đóng menu khi bấm ra ngoài hoặc nhấn Esc.
  useEffect(() => {
    if (!menu) return
    const onDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setMenu(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenu(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  /** Nút chính: có màn hình 2 thì chiếu thẳng ra đó; không thì mở menu. */
  async function primaryClick(): Promise<void> {
    if (menu) return setMenu(false)
    setError(null)
    const list = await api.listDisplays()
    const action = outputButtonAction(programOutput.isOpen, list)
    if (action.kind === 'open') {
      const d = list.find((x) => x.id === action.displayId)
      if (d) return openOn(d)
    }
    setDisplays(list)
    setMenu(true)
  }

  async function toggleMenu(): Promise<void> {
    if (menu) return setMenu(false)
    setError(null)
    // Lấy lại danh sách mỗi lần mở: màn hình có thể vừa được cắm thêm.
    setDisplays(await api.listDisplays())
    setMenu(true)
  }

  async function openOn(d: DisplayInfo): Promise<void> {
    setMenu(false)
    const ok = await openProgramOutputOn(d.id)
    setOpen(ok)
    if (!ok) setError('Không mở được cửa sổ output. Hãy thử lại hoặc chọn màn hình khác.')
  }

  function closeOutput(): void {
    setMenu(false)
    closeProgramOutput()
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="relative flex gap-0.5">
      <button
        className={`btn ${open ? '!border-accent !bg-accent !text-white' : ''}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-pressed={open}
        aria-label={open ? 'Output đang mở, chọn để đổi màn hình hoặc đóng' : 'Mở cửa sổ Program output toàn màn hình'}
        title="Xuất Program ra màn hình phụ / máy chiếu (Esc trong cửa sổ output để đóng)"
        onClick={() => void primaryClick()}
      >
        <MonitorUp size={14} /> Output
      </button>
      <button
        className="btn !px-1"
        aria-haspopup="menu"
        aria-label="Chọn màn hình cho output"
        title="Chọn màn hình cho output"
        onClick={() => void toggleMenu()}
      >
        <ChevronUp size={14} />
      </button>

      {menu && (
        <div
          role="menu"
          className="absolute bottom-full right-0 z-40 mb-2 w-[300px] rounded-md border border-line bg-panel p-1 shadow-2xl"
        >
          <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-mute">Chọn màn hình</div>
          {displays.length === 0 && <div className="px-2 py-2 text-xs text-mute">Không tìm thấy màn hình nào.</div>}
          {displays.length === 1 && (
            <div className="mb-1 rounded bg-warn/10 px-2 py-1.5 text-[11px] leading-snug text-warn">
              Chỉ thấy 1 màn hình. Nếu đã cắm máy chiếu / màn hình 2: bấm <b>Win + P</b> và chọn <b>Mở rộng (Extend)</b>, rồi bấm Output lại.
            </div>
          )}
          {displays.map((d) => (
            <button
              key={d.id}
              role="menuitem"
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-line focus-visible:bg-line"
              onClick={() => void openOn(d)}
            >
              <Monitor size={14} className="shrink-0 text-mute" />
              <span className="truncate">{d.label}</span>
            </button>
          ))}
          {open && (
            <button
              role="menuitem"
              className="mt-1 flex w-full items-center gap-2 rounded border-t border-line px-2 py-1.5 text-left text-xs text-program hover:bg-line focus-visible:bg-line"
              onClick={closeOutput}
            >
              <X size={14} /> Đóng output
            </button>
          )}
        </div>
      )}

      {error && !menu && (
        <div role="alert" className="absolute bottom-full right-0 z-40 mb-2 w-[300px] rounded-md border border-program/60 bg-panel p-2 text-xs">
          {error}
        </div>
      )}
    </div>
  )
}
