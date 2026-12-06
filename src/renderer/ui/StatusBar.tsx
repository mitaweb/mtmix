import { PROGRAM_SIZE, TARGET_FPS } from '../engine/compositor'
import { formatBitrate, outputTone, type OutputKind } from '../store/outputs'
import { useEffect, useState } from 'react'
import { formatLoad, recentStalls, type PerfLoad } from '@shared/perf'
import { api } from '../bridge'
import { usePerfStalls } from '../store/perfStalls'
import { useStore } from '../store/useStore'

const TONE_TEXT = {
  idle: 'opacity-60',
  connecting: 'text-warn',
  live: 'font-semibold text-program',
  stopping: 'text-warn',
  error: 'font-semibold text-program'
} as const

function OutputIndicator({ kind }: { kind: OutputKind }) {
  const st = useStore((s) => s.outputs[kind])
  const tone = outputTone(st.status)
  const name = kind === 'record' ? 'REC' : 'LIVE'
  const state =
    tone === 'live'
      ? `${st.fps !== undefined ? `${st.fps.toFixed(0)} fps` : '…'} · ${formatBitrate(st.bitrateKbps)}`
      : tone === 'connecting'
        ? 'đang kết nối'
        : tone === 'stopping'
          ? 'đang dừng'
          : tone === 'error'
            ? 'lỗi'
            : '—'
  const title = `${kind === 'record' ? 'Ghi hình' : 'Stream'} (ffmpeg): ${state}${st.speed ? ` · tốc độ ${st.speed.toFixed(2)}x` : ''}`
  return (
    <span className={`tabular-nums ${TONE_TEXT[tone]}`} title={title}>
      {name} {state}
    </span>
  )
}

/** CPU (MTMix / toàn máy, % như Task Manager) và RAM (MTMix / đang dùng trên tổng), cập nhật mỗi giây. */
function LoadIndicator() {
  const [load, setLoad] = useState<PerfLoad | null>(null)
  useEffect(() => api.perf.onStats(setLoad), [])
  if (!load) return null
  const f = formatLoad(load)
  const hot = load.sysCpu !== null && load.sysCpu >= 85
  const memHot = f.sysMemPct >= 90
  return (
    <>
      <span className={`tabular-nums ${hot ? 'font-semibold text-warn' : ''}`} title="CPU: MTMix / toàn máy (% toàn bộ CPU, như Task Manager)">
        CPU {f.appCpu} / máy {f.sysCpu}
      </span>
      <span className={`tabular-nums ${memHot ? 'font-semibold text-warn' : ''}`} title="RAM: MTMix · máy đang dùng / tổng">
        RAM {f.appMem} · máy {f.sysMem}
      </span>
    </>
  )
}

function StallBadge() {
  const list = usePerfStalls((s) => s.list)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 2000)
    return () => window.clearInterval(t)
  }, [])
  const { count, last } = recentStalls(list, now)
  if (count === 0 || !last) return null
  const at = new Date(last.at).toLocaleTimeString('vi-VN')
  return (
    <span className="rounded bg-warn/20 px-1.5 font-semibold tabular-nums text-warn" role="status" title={`Lần giật gần nhất lúc ${at}\n${last.causes.join('\n')}`}>
      Giật: {count} lần
    </span>
  )
}

export function StatusBar() {
  const fps = useStore((s) => s.fps)
  const toast = useStore((s) => s.toast)
  const low = fps > 0 && fps < TARGET_FPS * 0.9
  return (
    <div className="flex h-6 shrink-0 items-center gap-4 border-t border-line bg-bg px-3 text-[11px] text-mute">
      <span className={low ? 'text-warn' : ''} title="FPS render thực tế của compositor">
        {fps.toFixed(1)} FPS
      </span>
      <span>
        {PROGRAM_SIZE.w}×{PROGRAM_SIZE.h}
      </span>
      <OutputIndicator kind="record" />
      <OutputIndicator kind="stream" />
      <LoadIndicator />
      <StallBadge />
      <div className="flex-1" />
      {toast && (
        <span role="status" className="text-ink">
          {toast}
        </span>
      )}
      <span className="truncate" title="Phát triển bởi MT DIGITAL">
        Phát triển bởi <span className="font-semibold text-ink">MT DIGITAL</span>
        {' - '}
        <a className="hover:text-ink hover:underline" href="https://mtdigital.vn" target="_blank" rel="noreferrer">
          mtdigital.vn
        </a>
        {' - '}
        <a className="hover:text-ink hover:underline" href="https://zalo.me/0929988181" target="_blank" rel="noreferrer">
          Zalo 0929.98.81.81
        </a>
        {' - Marketing + Viết phần mềm'}
      </span>
    </div>
  )
}
