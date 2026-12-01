import { Volume2, VolumeX } from 'lucide-react'
import { formatDb, type Level } from '../../engine/audio/math'
import { Fader } from './Fader'
import { LevelMeter } from './LevelMeter'

export interface MixerChannel {
  id: string
  name: string
  db: number
  muted: boolean
  followsVideo: boolean
  onAir: boolean
}

export interface ChannelStripProps {
  name: string
  db: number
  muted: boolean
  /** Hidden on the master strip. */
  followsVideo?: boolean
  onAir?: boolean
  isMaster?: boolean
  getLevel: () => Level | undefined
  onGainChange: (db: number) => void
  onMuteChange: (muted: boolean) => void
  onFollowsVideoChange?: (follows: boolean) => void
}

const SCALE: Array<[string, number]> = [
  ['+10', 1],
  ['0', 0.75],
  ['-20', 0.5],
  ['-40', 0.25]
]

export function ChannelStrip(p: ChannelStripProps) {
  const dim = p.muted
  const silencedByAfv = !p.isMaster && p.followsVideo && !p.onAir
  return (
    <section
      aria-label={p.isMaster ? 'Kênh tổng' : `Kênh ${p.name}`}
      className={`flex h-full w-[76px] shrink-0 flex-col items-stretch gap-1.5 rounded-md border bg-[#141821] p-1.5 ${
        p.isMaster ? 'border-[#6366F1]/60' : 'border-[#232A36]'
      }`}
    >
      <div className="flex items-center gap-1" title={p.name}>
        {!p.isMaster && (
          <span
            aria-label={p.onAir ? 'Đang lên sóng' : 'Không lên sóng'}
            className={`h-2 w-2 shrink-0 rounded-full ${p.onAir ? 'bg-[#EF4444]' : 'bg-[#232A36]'}`}
          />
        )}
        <span className="truncate text-[11px] font-medium leading-4 text-[#E6E9EF]">{p.name}</span>
      </div>

      <div className={`flex min-h-[120px] flex-1 items-stretch justify-center gap-1 ${dim ? 'opacity-60' : ''}`}>
        <div className="relative w-5 text-[9px] tabular-nums text-[#8A93A6]" aria-hidden>
          {SCALE.map(([t, pos]) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 leading-none"
              style={{ bottom: `${pos * 100}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        <Fader
          db={p.db}
          onChange={p.onGainChange}
          label={p.isMaster ? 'Fader kênh tổng' : `Fader ${p.name}`}
        />
        <LevelMeter getLevel={p.getLevel} label={p.isMaster ? 'Mức âm kênh tổng' : `Mức âm ${p.name}`} />
      </div>

      <output
        aria-label={`Mức ${p.isMaster ? 'kênh tổng' : p.name}`}
        className="block rounded bg-[#0B0D12] py-0.5 text-center text-[11px] tabular-nums text-[#E6E9EF]"
      >
        {formatDb(p.db)} <span className="text-[#8A93A6]">dB</span>
      </output>

      <button
        type="button"
        aria-pressed={p.muted}
        aria-label={p.muted ? `Bỏ tắt tiếng ${p.name}` : `Tắt tiếng ${p.name}`}
        title={p.muted ? 'Bỏ tắt tiếng' : 'Tắt tiếng'}
        onClick={() => p.onMuteChange(!p.muted)}
        className={`flex h-7 items-center justify-center gap-1 rounded text-[11px] font-medium outline-none transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
          p.muted ? 'bg-[#EF4444] text-white' : 'bg-[#232A36] text-[#E6E9EF] hover:bg-[#2C3544]'
        }`}
      >
        {p.muted ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />}
        Tắt
      </button>

      {!p.isMaster && p.onFollowsVideoChange && (
        <button
          type="button"
          aria-pressed={!!p.followsVideo}
          aria-label={`Âm thanh theo hình: ${p.name}`}
          title="Âm thanh theo hình: chỉ nghe khi nguồn đang lên sóng"
          onClick={() => p.onFollowsVideoChange?.(!p.followsVideo)}
          className={`h-6 rounded text-[10px] font-semibold tracking-wide outline-none transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
            p.followsVideo
              ? silencedByAfv
                ? 'bg-[#F59E0B]/25 text-[#F59E0B]'
                : 'bg-[#22C55E]/20 text-[#22C55E]'
              : 'bg-[#232A36] text-[#8A93A6] hover:bg-[#2C3544]'
          }`}
        >
          AFV
        </button>
      )}
    </section>
  )
}
