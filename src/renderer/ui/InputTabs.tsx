import { Check, ChevronRight, LayoutGrid, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useStore } from '../store/useStore'
import { tabBadges, type TabBadge } from '../store/tabs'
import { ContextMenu, MENU_ITEM } from './ContextMenu'

export const TABPANEL_ID = 'input-tabpanel'
const tabDomId = (id: string | null): string => `input-tab-${id ?? 'all'}`
const MIME_INPUT = 'text/mtmix-input'
const MIME_TAB = 'text/mtmix-tab'

function Dots({ badge }: { badge: TabBadge }) {
  return (
    <>
      {badge.program && (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-program" title="Có input đang ở Program">
          <span className="sr-only">Có input đang ở Program</span>
        </span>
      )}
      {badge.preview && (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-preview" title="Có input đang ở Preview">
          <span className="sr-only">Có input đang ở Preview</span>
        </span>
      )}
    </>
  )
}

const TAB_BASE =
  'group relative flex h-7 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[12px] font-medium transition-colors duration-100'
const tabTone = (active: boolean, over: boolean): string =>
  `${active ? 'border-accent bg-panel text-ink' : 'border-transparent text-mute hover:bg-panel hover:text-ink'} ${over ? 'bg-panel2 !text-ink outline outline-1 -outline-offset-1 outline-accent' : ''}`

export function InputTabs() {
  const tabs = useStore((s) => s.production.tabs)
  const activeTabId = useStore((s) => s.production.activeTabId)
  const inputs = useStore((s) => s.production.inputs)
  const programId = useStore((s) => s.production.programId)
  const previewId = useStore((s) => s.production.previewId)
  const dispatch = useStore((s) => s.dispatch)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null | undefined>(undefined)
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const badges = useMemo(
    () => tabBadges({ inputs, tabs, activeTabId, programId, previewId }),
    [inputs, tabs, activeTabId, programId, previewId]
  )

  const order: (string | null)[] = [null, ...tabs.map((t) => t.id)]

  const create = (): void => {
    const id = crypto.randomUUID()
    dispatch({ type: 'createTab', id })
    dispatch({ type: 'setActiveTab', id })
    setRenamingId(id)
  }

  const remove = (id: string): void => {
    const t = tabs.find((x) => x.id === id)
    if (!t) return
    const n = t.inputIds.length
    const msg = `Xoá tab "${t.name}"?${n > 0 ? ` ${n} input trong tab vẫn được giữ lại (chỉ bỏ khỏi tab).` : ''}`
    if (window.confirm(msg)) dispatch({ type: 'deleteTab', id })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, id: string | null): void => {
    if (renamingId) return
    const i = order.indexOf(id)
    let next: number | null = null
    if (e.key === 'ArrowRight') next = (i + 1) % order.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + order.length) % order.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = order.length - 1
    else if (e.key === 'F2' && id) setRenamingId(id)
    else if (e.key === 'Delete' && id) remove(id)
    if (next !== null) {
      e.preventDefault()
      dispatch({ type: 'setActiveTab', id: order[next] })
      requestAnimationFrame(() => document.getElementById(tabDomId(order[next]))?.focus())
    }
  }

  return (
    <div className="flex h-7 shrink-0 items-end gap-0.5 border-b border-line px-3">
      <div ref={listRef} role="tablist" aria-label="Nhóm input" className="flex min-w-0 items-end gap-0.5 overflow-x-auto">
        <button
          role="tab"
          id={tabDomId(null)}
          aria-selected={activeTabId === null}
          aria-controls={TABPANEL_ID}
          tabIndex={activeTabId === null ? 0 : -1}
          className={`${TAB_BASE} ${tabTone(activeTabId === null, overId === null)}`}
          onClick={() => dispatch({ type: 'setActiveTab', id: null })}
          onKeyDown={(e) => onKeyDown(e, null)}
        >
          <LayoutGrid size={12} />
          Tất cả
          <span className="rounded bg-black/40 px-1 text-[10px] tabular-nums">{badges.all.count}</span>
          <Dots badge={badges.all} />
        </button>

        {tabs.map((t, idx) => {
          const active = t.id === activeTabId
          const badge = badges.byTab[t.id]
          return (
            <div
              key={t.id}
              role="presentation"
              className="flex shrink-0 items-end"
              draggable={renamingId !== t.id}
              onDragStart={(e) => {
                e.dataTransfer.setData(MIME_TAB, t.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                const types = e.dataTransfer.types
                if (types.includes(MIME_INPUT) || types.includes(MIME_TAB)) {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = types.includes(MIME_INPUT) ? 'copy' : 'move'
                  setOverId(t.id)
                }
              }}
              onDragLeave={() => setOverId(undefined)}
              onDrop={(e) => {
                setOverId(undefined)
                const inputId = e.dataTransfer.getData(MIME_INPUT)
                const tabId = e.dataTransfer.getData(MIME_TAB)
                if (inputId) dispatch({ type: 'assignInputToTab', tabId: t.id, inputId })
                else if (tabId && tabId !== t.id) dispatch({ type: 'moveTab', id: tabId, toIndex: idx })
              }}
            >
              {renamingId === t.id ? (
                <input
                  autoFocus
                  className="field !h-6 !w-32 !py-0 text-[12px]"
                  defaultValue={t.name}
                  aria-label="Tên tab"
                  maxLength={40}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    dispatch({ type: 'renameTab', id: t.id, name: e.target.value })
                    setRenamingId(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') setRenamingId(null)
                  }}
                />
              ) : (
                <button
                  role="tab"
                  id={tabDomId(t.id)}
                  aria-selected={active}
                  aria-controls={TABPANEL_ID}
                  tabIndex={active ? 0 : -1}
                  title="Bấm đúp hoặc F2 để đổi tên. Kéo để sắp xếp. Thả input vào để thêm."
                  className={`${TAB_BASE} ${tabTone(active, overId === t.id)}`}
                  onClick={() => dispatch({ type: 'setActiveTab', id: t.id })}
                  onDoubleClick={() => setRenamingId(t.id)}
                  onKeyDown={(e) => onKeyDown(e, t.id)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setMenu({ x: e.clientX, y: e.clientY, id: t.id })
                  }}
                >
                  <span className="max-w-[140px] truncate">{t.name}</span>
                  <span className="rounded bg-black/40 px-1 text-[10px] tabular-nums">{badge.count}</span>
                  <Dots badge={badge} />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <button
        className="mb-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded text-mute transition-colors hover:bg-panel2 hover:text-ink"
        aria-label="Tạo tab mới"
        title="Tạo tab mới"
        onClick={create}
      >
        <Plus size={14} />
      </button>
      <span className="mb-1.5 ml-2 hidden text-[11px] text-mute xl:inline">Ctrl+Tab đổi tab</span>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} label="Tab" onClose={() => setMenu(null)}>
          <button
            role="menuitem"
            className={MENU_ITEM}
            onClick={() => {
              setRenamingId(menu.id)
              setMenu(null)
            }}
          >
            <Pencil size={13} /> Đổi tên
          </button>
          <button
            role="menuitem"
            className={`${MENU_ITEM} hover:!text-program`}
            onClick={() => {
              const id = menu.id
              setMenu(null)
              remove(id)
            }}
          >
            <Trash2 size={13} /> Xoá tab
          </button>
        </ContextMenu>
      )}
    </div>
  )
}

/** Menu chuột phải của ô input: "Chuyển vào tab ▸" với ô tick cho từng tab. */
export function TileTabMenu({ inputId, x, y, onClose }: { inputId: string; x: number; y: number; onClose: () => void }) {
  const tabs = useStore((s) => s.production.tabs)
  const dispatch = useStore((s) => s.dispatch)
  const [open, setOpen] = useState(true)

  const toggle = (tabId: string, member: boolean): void =>
    dispatch({ type: member ? 'unassignInputFromTab' : 'assignInputToTab', tabId, inputId })

  return (
    <ContextMenu x={x} y={y} label="Input" onClose={onClose}>
      <button
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={MENU_ITEM}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setOpen(true)
          if (e.key === 'ArrowLeft') setOpen(false)
        }}
      >
        Chuyển vào tab <ChevronRight size={13} className={`ml-auto transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div role="group" aria-label="Chuyển vào tab" className="ml-2 border-l border-line pl-1">
          {tabs.length === 0 && <div className="px-2 py-1 text-[11px] text-mute">Chưa có tab nào.</div>}
          {tabs.map((t) => {
            const member = t.inputIds.includes(inputId)
            return (
              <button
                key={t.id}
                role="menuitemcheckbox"
                aria-checked={member}
                className={MENU_ITEM}
                onClick={() => toggle(t.id, member)}
              >
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border border-line">
                  {member && <Check size={11} className="text-accent" />}
                </span>
                <span className="truncate">{t.name}</span>
              </button>
            )
          })}
          <button
            role="menuitem"
            className={MENU_ITEM}
            onClick={() => {
              const id = crypto.randomUUID()
              dispatch({ type: 'createTab', id })
              dispatch({ type: 'assignInputToTab', tabId: id, inputId })
              dispatch({ type: 'setActiveTab', id })
              onClose()
            }}
          >
            <Plus size={13} /> Tab mới…
          </button>
        </div>
      )}
    </ContextMenu>
  )
}
