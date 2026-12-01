import { useEffect, useRef } from 'react'

interface Props {
  canvas: HTMLCanvasElement
  label: string
  tone: 'program' | 'preview'
  name: string
}

/** Khung hiển thị: gắn canvas do engine sở hữu vào DOM. */
export function Monitor({ canvas, label, tone, name }: Props) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = host.current
    if (!el) return
    canvas.className = `block max-h-full max-w-full rounded-[3px] ring-2 ${tone === 'program' ? 'ring-program' : 'ring-preview'}`
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', `Màn hình ${label}: ${name}`)
    el.appendChild(canvas)
    return () => {
      if (canvas.parentNode === el) el.removeChild(canvas)
    }
  }, [canvas, tone, label, name])

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5" aria-label={label}>
      <div className="flex items-center gap-2">
        <span
          className={`rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-white ${tone === 'program' ? 'bg-program' : 'bg-preview !text-black'}`}
        >
          {label.toUpperCase()}
        </span>
        <span className="truncate text-[12px] text-mute">{name}</span>
      </div>
      <div ref={host} className="flex min-h-0 flex-1 items-center justify-center rounded bg-black/40 p-1" />
    </section>
  )
}
