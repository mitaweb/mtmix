import { useCallback, useRef } from 'react'
import { Headphones, HeadphoneOff } from 'lucide-react'
import type { Level } from '../../engine/audio/math'
import { ChannelStrip, type MixerChannel } from './ChannelStrip'

export type { MixerChannel } from './ChannelStrip'

export interface AudioMixerPanelProps {
  channels: MixerChannel[]
  master: { db: number; muted: boolean }
  /** Snapshot of all meters, e.g. () => audioMixer.getLevels(). Called at most once per frame for all strips. */
  getLevels: () => Record<string, Level>
  onGainChange: (id: string, db: number) => void
  onMuteChange: (id: string, muted: boolean) => void
  onFollowsVideoChange: (id: string, follows: boolean) => void
  onMasterGainChange: (db: number) => void
  onMasterMuteChange: (muted: boolean) => void
  /** Optional speaker monitor toggle (default off to avoid feedback). */
  monitor?: { on: boolean; onChange: (on: boolean) => void }
}

export function AudioMixerPanel(p: AudioMixerPanelProps) {
  // One getLevels() call per frame, shared by every meter.
  const cache = useRef<{ t: number; v: Record<string, Level> }>({ t: -1, v: {} })
  const getLevelsRef = useRef(p.getLevels)
  getLevelsRef.current = p.getLevels
  const levelFor = useCallback(
    (id: string) => () => {
      const now = performance.now()
      if (now - cache.current.t > 8) cache.current = { t: now, v: getLevelsRef.current() }
      return cache.current.v[id]
    },
    []
  )

  return (
    <section aria-label="Bộ trộn âm thanh" className="flex h-full min-h-0 flex-col bg-[#0B0D12] text-[#E6E9EF]">
      <header className="flex items-center justify-between border-b border-[#232A36] px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8A93A6]">Âm thanh</h2>
        {p.monitor && (
          <button
            type="button"
            aria-pressed={p.monitor.on}
            aria-label="Nghe thử qua loa"
            title="Nghe thử qua loa (dễ bị hú nếu dùng micro)"
            onClick={() => p.monitor?.onChange(!p.monitor.on)}
            className={`flex h-7 items-center gap-1 rounded px-2 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
              p.monitor.on ? 'bg-[#6366F1] text-white' : 'bg-[#232A36] text-[#E6E9EF] hover:bg-[#2C3544]'
            }`}
          >
            {p.monitor.on ? <Headphones size={14} aria-hidden /> : <HeadphoneOff size={14} aria-hidden />}
            Nghe thử
          </button>
        )}
      </header>

      <div className="flex min-h-0 flex-1 gap-2 p-2">
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1">
          {p.channels.length === 0 && (
            <p className="m-auto px-2 text-center text-xs text-[#8A93A6]">Chưa có nguồn nào có âm thanh.</p>
          )}
          {p.channels.map((c) => (
            <ChannelStrip
              key={c.id}
              name={c.name}
              db={c.db}
              muted={c.muted}
              followsVideo={c.followsVideo}
              onAir={c.onAir}
              getLevel={levelFor(c.id)}
              onGainChange={(db) => p.onGainChange(c.id, db)}
              onMuteChange={(m) => p.onMuteChange(c.id, m)}
              onFollowsVideoChange={(f) => p.onFollowsVideoChange(c.id, f)}
            />
          ))}
        </div>
        <ChannelStrip
          isMaster
          name="Tổng"
          db={p.master.db}
          muted={p.master.muted}
          getLevel={levelFor('master')}
          onGainChange={p.onMasterGainChange}
          onMuteChange={p.onMasterMuteChange}
        />
      </div>
    </section>
  )
}
