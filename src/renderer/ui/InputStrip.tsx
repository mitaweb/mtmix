import {
  Blend,
  ChevronDown,
  Eye,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { pptMode, type PowerPointInput } from '@shared/remoteInputs'
import { OVERLAY_COUNT, type InputConfig } from '@shared/types'
import { getCompositor } from '../engine/engine'
import { STRIP_HEIGHT_DEFAULT, STRIP_HEIGHT_KEY, STRIP_ZOOM_KEY, clampStripHeight, nextStripZoom, parseStripZoom } from './stripZoom'
import { formatDb } from '../engine/audio/math'
import { dbToSlider, sliderToDb, toMixerDb, withAudio } from '../store/audio'
import { navPatch, supportsNav } from '../store/navigation'
import { nowMs, useStore } from '../store/useStore'
import { ADD_SECTIONS, metaFor } from './addMenu'
import { InputTabs, TABPANEL_ID, TileTabMenu } from './InputTabs'
import { PptLiveBar } from './PptLiveBar'
import { RemainingTime } from './RemainingTime'
import { SeekBar } from './SeekBar'
import { visibleInputs } from '../store/tabs'

function AddMenu() {
  const [open, setOpen] = useState(false)
  // Chiều cao tối đa = khoảng trống phía trên nút, để menu (mở lên trên) không tràn khỏi mép cửa sổ.
  const [maxH, setMaxH] = useState(520)
  const addInputOfKind = useStore((s) => s.addInputOfKind)
  const ref = useRef<HTMLDivElement>(null)

  const toggle = (): void => {
    if (!open && ref.current) setMaxH(Math.max(160, Math.floor(ref.current.getBoundingClientRect().top) - 12))
    setOpen((o) => !o)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        className="btn btn-accent"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Thêm input mới"
        onClick={toggle}
      >
        <Plus size={14} /> Thêm input <ChevronDown size={12} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Loại input"
          style={{ maxHeight: maxH }}
          className="absolute bottom-full left-0 z-30 mb-1 w-[min(600px,calc(100vw-32px))] columns-3 gap-1 overflow-y-auto rounded-md border border-line bg-panel p-1 shadow-xl"
        >
          {ADD_SECTIONS.map((section) => (
            <div key={section.title} role="group" aria-label={section.title} className="break-inside-avoid py-0.5">
              <div className="px-2 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-wide text-mute">{section.title}</div>
              {section.items.map(({ key, kind, template, label, Icon }) => (
                <button
                  key={key}
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-panel2"
                  onClick={() => {
                    setOpen(false)
                    void addInputOfKind(kind, template)
                  }}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Tile({ input, index }: { input: InputConfig; index: number }) {
  const dispatch = useStore((s) => s.dispatch)
  const setEditing = useStore((s) => s.setEditing)
  const isProgram = useStore((s) => s.production.programId === input.id)
  const isPreview = useStore((s) => s.production.previewId === input.id)
  const overlays = useStore((s) => s.production.overlays)
  const [renaming, setRenaming] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  // Đang kéo thanh tua: không cho ô bị kéo-thả sắp xếp.
  const seeking = useRef(false)
  const [seekDrag, setSeekDrag] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const thumb = useRef<HTMLCanvasElement>(null)
  const { Icon, label: kindLabel } = metaFor(input as InputConfig & { template?: string })
  const timed = input.kind === 'video' || input.kind === 'list' || input.kind === 'audioFile'
  // Ô có timeline: huy hiệu và nút ở đáy đẩy lên trên đường tua.
  const lift = timed ? 'bottom-[15px]' : 'bottom-1'
  const livePpt = input.kind === 'powerpoint' && pptMode(input as PowerPointInput) === 'live'

  useEffect(() => {
    const c = thumb.current
    const comp = getCompositor()
    if (!c || !comp) return
    // Chỉ vẽ thumbnail khi ô đang nhìn thấy (cuộn ngang dải input): ô ngoài màn hình không tốn CPU/GPU.
    let unregister: (() => void) | null = null
    const io = new IntersectionObserver((entries) => {
      const visible = entries[entries.length - 1]?.isIntersecting ?? false
      if (visible && !unregister) unregister = comp.registerThumb(input.id, c)
      else if (!visible && unregister) {
        unregister()
        unregister = null
      }
    })
    io.observe(c)
    return () => {
      io.disconnect()
      unregister?.()
    }
  }, [input.id])

  const ring = isProgram ? 'ring-2 ring-program' : isPreview ? 'ring-2 ring-preview' : 'ring-1 ring-line'
  const num = index + 1
  const btn = 'btn !min-h-[26px] !px-1.5'
  const navigate = (dir: 1 | -1): void => {
    const count = (getCompositor()?.getSource(input.id) as { slideCount?: number } | undefined)?.slideCount ?? 0
    const patch = navPatch(input, dir, count)
    if (patch) dispatch({ type: 'updateInput', id: input.id, patch })
  }

  return (
    <article
      className={`flex w-[208px] shrink-0 flex-col gap-1.5 rounded-md bg-panel p-2 ${dragOver ? 'outline outline-2 outline-accent' : ''}`}
      aria-label={`Input ${num}: ${input.name}`}
      draggable={!renaming && !seekDrag}
      onContextMenu={(e) => {
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY })
      }}
      onDragStart={(e) => {
        if (seeking.current) {
          e.preventDefault()
          return
        }
        e.dataTransfer.setData('text/mtmix-input', input.id)
        e.dataTransfer.effectAllowed = 'copyMove'
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/mtmix-input')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false)
        const id = e.dataTransfer.getData('text/mtmix-input')
        if (id && id !== input.id) dispatch({ type: 'reorderInput', id, toIndex: index })
      }}
    >
      <div className={`group relative overflow-hidden rounded-[3px] ${ring}`}>
        <canvas
          ref={thumb}
          className="block aspect-video w-full cursor-pointer bg-black"
          onClick={() => dispatch({ type: 'setPreview', id: input.id })}
          aria-hidden="true"
        />
        <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-bold tabular-nums">{num}</span>
        <span className="absolute right-1 top-1 rounded bg-black/70 p-1" title={kindLabel}>
          <Icon size={11} />
        </span>
        {(isProgram || isPreview) && (
          <span
            className={`absolute ${lift} left-1 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${isProgram ? 'bg-program text-white' : 'bg-preview text-black'}`}
          >
            {isProgram ? 'PGM' : 'PRV'}
          </span>
        )}
        {timed && <RemainingTime id={input.id} isProgram={isProgram} lifted />}
        {timed && (
          <SeekBar
            id={input.id}
            variant="tile"
            tone={isProgram ? 'program' : isPreview ? 'preview' : 'idle'}
            showLabel
            onDragging={(d) => {
              seeking.current = d
              setSeekDrag(d)
            }}
          />
        )}
        {supportsNav(input) && !livePpt && (
          <div className={`absolute ${lift} right-1 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 peer-data-[active=true]/seek:pointer-events-none peer-data-[active=true]/seek:!opacity-0`}>
            <button
              className="rounded bg-black/75 p-1 hover:bg-black"
              aria-label={input.kind === 'powerpoint' ? 'Slide trước' : 'Mục trước'}
              title={input.kind === 'powerpoint' ? 'Slide trước' : 'Mục trước'}
              onClick={() => navigate(-1)}
            >
              <SkipBack size={12} />
            </button>
            <button
              className="rounded bg-black/75 p-1 hover:bg-black"
              aria-label={input.kind === 'powerpoint' ? 'Slide sau' : 'Mục sau'}
              title={input.kind === 'powerpoint' ? 'Slide sau' : 'Mục sau'}
              onClick={() => navigate(1)}
            >
              <SkipForward size={12} />
            </button>
          </div>
        )}
        {input.kind === 'video' && (
          <div className={`absolute ${lift} right-1 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 peer-data-[active=true]/seek:pointer-events-none peer-data-[active=true]/seek:!opacity-0`}>
            <button
              className="rounded bg-black/75 p-1 hover:bg-black"
              aria-label={input.playing ? 'Tạm dừng video' : 'Phát video'}
              title={input.playing ? 'Tạm dừng' : 'Phát'}
              onClick={() => dispatch({ type: 'updateInput', id: input.id, patch: { playing: !input.playing } })}
            >
              {input.playing ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <button
              className="rounded bg-black/75 p-1 hover:bg-black"
              aria-label="Phát lại từ đầu"
              title="Phát lại từ đầu"
              onClick={() => dispatch({ type: 'restartVideo', id: input.id })}
            >
              <RotateCcw size={12} />
            </button>
            <button
              className={`rounded p-1 hover:bg-black ${input.loop ? 'bg-accent' : 'bg-black/75'}`}
              aria-label="Lặp lại video"
              aria-pressed={input.loop}
              title={input.loop ? 'Lặp: bật' : 'Lặp: tắt'}
              onClick={() => dispatch({ type: 'updateInput', id: input.id, patch: { loop: !input.loop } })}
            >
              <Repeat size={12} />
            </button>
          </div>
        )}
      </div>

      {livePpt && <PptLiveBar input={input as PowerPointInput} isProgram={isProgram} num={num} />}

      <div className="flex items-center gap-1">
        {renaming ? (
          <input
            autoFocus
            className="field !py-0.5 text-[12px]"
            defaultValue={input.name}
            aria-label="Tên input"
            onBlur={(e) => {
              dispatch({ type: 'renameInput', id: input.id, name: e.target.value })
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
          />
        ) : (
          <button
            className="min-w-0 flex-1 truncate text-left text-[12px] font-medium hover:text-white"
            title="Bấm đúp để đổi tên"
            onDoubleClick={() => setRenaming(true)}
            onKeyDown={(e) => e.key === 'F2' && setRenaming(true)}
          >
            {input.name}
          </button>
        )}
        <button className={btn} aria-label={`Thuộc tính input ${num}`} title="Thuộc tính input" onClick={() => setEditing(input.id)}>
          <SlidersHorizontal size={13} />
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button className={btn} aria-label={`Đưa input ${num} vào Preview`} title="Preview" onClick={() => dispatch({ type: 'setPreview', id: input.id })}>
          <Eye size={13} />
        </button>
        <button className={btn} aria-label={`Cut input ${num} lên Program`} title="Cut" onClick={() => dispatch({ type: 'quickPlay', id: input.id, kind: 'cut', now: nowMs() })}>
          <Scissors size={13} />
        </button>
        <button className={btn} aria-label={`Fade input ${num} lên Program`} title="Fade" onClick={() => dispatch({ type: 'quickPlay', id: input.id, kind: 'fade', now: nowMs() })}>
          <Blend size={13} />
        </button>
        <div className="ml-auto flex gap-0.5" role="group" aria-label="Overlay">
          {Array.from({ length: OVERLAY_COUNT }, (_, ch) => {
            const slot = overlays[ch]
            const mine = slot.inputId === input.id
            const lit = mine && slot.on
            return (
              <button
                key={ch}
                aria-pressed={lit}
                aria-label={`Overlay ${ch + 1} cho input ${num}`}
                title={`Overlay ${ch + 1}${lit ? ' (đang bật)' : ''}`}
                className={`h-[26px] w-[18px] rounded border text-[11px] font-semibold tabular-nums transition-colors ${
                  lit ? 'border-accent bg-accent text-white' : mine ? 'border-accent text-accent' : 'border-line text-mute hover:text-ink'
                }`}
                onClick={() => dispatch({ type: 'toggleOverlayInput', channel: ch, inputId: input.id })}
              >
                {ch + 1}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          className={`${btn} ${input.audio.muted ? '!text-warn' : ''}`}
          aria-pressed={input.audio.muted}
          aria-label={input.audio.muted ? `Bật tiếng input ${num}` : `Tắt tiếng input ${num}`}
          title={input.audio.muted ? 'Đang tắt tiếng' : 'Tắt tiếng'}
          onClick={() => dispatch({ type: 'updateInput', id: input.id, patch: withAudio(input, { muted: !input.audio.muted }) })}
        >
          {input.audio.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={dbToSlider(input.audio.gainDb)}
          aria-label={`Âm lượng input ${num}`}
          title={`Âm lượng ${formatDb(toMixerDb(input.audio.gainDb))} dB`}
          className="min-w-0 flex-1"
          onChange={(e) => dispatch({ type: 'updateInput', id: input.id, patch: withAudio(input, { gainDb: sliderToDb(Number(e.target.value)) }) })}
        />
        <button
          className={`${btn} btn-danger`}
          aria-label={`Xoá input ${num}`}
          title="Xoá input"
          onClick={() => dispatch({ type: 'removeInput', id: input.id })}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {menu && <TileTabMenu inputId={input.id} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </article>
  )
}

export function InputStrip() {
  const inputs = useStore((s) => s.production.inputs)
  const tabs = useStore((s) => s.production.tabs)
  const activeTabId = useStore((s) => s.production.activeTabId)
  const visible = useMemo(() => visibleInputs({ inputs, tabs, activeTabId }), [inputs, tabs, activeTabId])
  const activeTab = tabs.find((t) => t.id === activeTabId)

  // Ctrl + lăn chuột trên danh sách: phóng to / thu nhỏ các ô (nhớ theo máy, chỉ là tiện ích hiển thị).
  const [zoom, setZoom] = useState(() => {
    try {
      return parseStripZoom(localStorage.getItem(STRIP_ZOOM_KEY))
    } catch {
      return 1
    }
  })
  const panelRef = useRef<HTMLDivElement>(null)

  // Chiều cao khung danh sách: kéo mép trên để đổi (khung cao hơn thì phóng to được nhiều hơn). Nhớ theo máy.
  const [stripH, setStripH] = useState(() => {
    try {
      const n = Number(localStorage.getItem(STRIP_HEIGHT_KEY))
      return Number.isFinite(n) && n > 0 ? n : STRIP_HEIGHT_DEFAULT
    } catch {
      return STRIP_HEIGHT_DEFAULT
    }
  })
  const startResize = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const startY = e.clientY
    const startH = stripH
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent): void => setStripH(clampStripHeight(startH + (startY - ev.clientY), window.innerHeight))
    const up = (): void => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  useEffect(() => {
    try {
      localStorage.setItem(STRIP_HEIGHT_KEY, String(Math.round(stripH)))
    } catch {
      /* bỏ qua */
    }
  }, [stripH])
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault() // không để trang / Chromium tự thu phóng
      // Mức phóng to tối đa = vừa đủ để một hàng ô nằm trọn trong khung (đo chiều cao ô ở 100%).
      const tile = el.querySelector('article')
      const z = zoomRef.current
      const fitMax = tile ? (el.clientHeight - 12) / (tile.getBoundingClientRect().height / z) : undefined
      setZoom(nextStripZoom(z, e.deltaY, fitMax))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(STRIP_ZOOM_KEY, String(zoom))
    } catch {
      /* không lưu được thì thôi */
    }
  }, [zoom])

  return (
    <section
      className="relative flex shrink-0 flex-col border-t border-line bg-bg"
      style={{ height: clampStripHeight(stripH, window.innerHeight) }}
      aria-label="Danh sách input"
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Kéo để đổi chiều cao danh sách input"
        title="Kéo để đổi chiều cao danh sách input (bấm đúp: về mặc định)"
        className="absolute inset-x-0 -top-1 z-20 h-2 cursor-row-resize hover:bg-accent/40"
        onPointerDown={startResize}
        onDoubleClick={() => setStripH(STRIP_HEIGHT_DEFAULT)}
      />
      <div className="flex h-9 shrink-0 items-center gap-3 px-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-mute">Input ({inputs.length})</h2>
        <AddMenu />
        <button
          className="btn !min-h-[24px] !px-2 text-[11px] tabular-nums"
          title="Ctrl + lăn chuột trên danh sách để phóng to / thu nhỏ các ô input. Bấm để về 100%."
          aria-label={`Thu phóng danh sách input: ${Math.round(zoom * 100)}%. Bấm để về 100%`}
          onClick={() => setZoom(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <span className="text-[11px] text-mute">Ctrl + lăn chuột: thu phóng. Phím 1–9: Preview. PageDown/PageUp hoặc ←/→: slide PowerPoint, B: màn đen. Tuỳ chỉnh phím tắt ở Cài đặt → Phím tắt. Kéo ô để sắp xếp hoặc thả lên tab. Chuột phải để chuyển tab.</span>
      </div>
      <InputTabs />
      <div
        role="tabpanel"
        id={TABPANEL_ID}
        aria-labelledby={`input-tab-${activeTabId ?? 'all'}`}
        ref={panelRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-2 pt-2"
      >
        {visible.length === 0 && (
          <div className="flex h-full w-full items-center justify-center rounded-md border border-dashed border-line text-mute">
            {inputs.length === 0
              ? 'Chưa có input. Bấm "Thêm input" để bắt đầu.'
              : `Tab "${activeTab?.name ?? ''}" chưa có input. Chuột phải vào một ô input, chọn "Chuyển vào tab", hoặc kéo ô thả lên tab.`}
          </div>
        )}
        {visible.length > 0 && (
          // CSS zoom phóng cả ô (hình, chữ, nút); các ô tự xuống hàng, cuộn dọc.
          <div className="flex flex-wrap items-start gap-2" style={{ zoom }}>
            {visible.map(({ input, number }) => (
              <Tile key={input.id} input={input} index={number - 1} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
