import { useMemo } from 'react'
import { getMixer } from '../engine/audio/router'
import { computeOnAir, hasAudioChannel, toMixerDb, withAudio } from '../store/audio'
import { useStore } from '../store/useStore'
import { AudioMixerPanel, type MixerChannel } from './mixer/AudioMixerPanel'

const getLevels = () => getMixer().getLevels()

/** Bộ trộn âm thanh (panel phải). Cùng trạng thái với nút tắt tiếng / thanh âm lượng trên từng ô input. */
export function AudioPanel() {
  const inputs = useStore((s) => s.production.inputs)
  const onAirKey = useStore((s) => computeOnAir(s.production).sort().join('|'))
  const master = useStore((s) => s.audio.master)
  const monitor = useStore((s) => s.audio.monitor)
  const dispatch = useStore((s) => s.dispatch)
  const dispatchAudio = useStore((s) => s.dispatchAudio)

  const channels = useMemo<MixerChannel[]>(() => {
    const onAir = new Set(onAirKey ? onAirKey.split('|') : [])
    return inputs.filter(hasAudioChannel).map((i) => ({
      id: i.id,
      name: i.name,
      db: toMixerDb(i.audio.gainDb),
      muted: i.audio.muted,
      followsVideo: i.audio.followVideo,
      onAir: onAir.has(i.id)
    }))
  }, [inputs, onAirKey])

  const patch = (id: string, p: Parameters<typeof withAudio>[1]): void => {
    const input = useStore.getState().production.inputs.find((i) => i.id === id)
    if (input) dispatch({ type: 'updateInput', id, patch: withAudio(input, p) })
  }

  return (
    <aside className="flex w-[330px] shrink-0 flex-col border-l border-line bg-panel" aria-label="Bộ trộn âm thanh">
      <AudioMixerPanel
        channels={channels}
        master={{ db: toMixerDb(master.db), muted: master.muted }}
        getLevels={getLevels}
        onGainChange={(id, db) => patch(id, { gainDb: db })}
        onMuteChange={(id, muted) => patch(id, { muted })}
        onFollowsVideoChange={(id, followVideo) => patch(id, { followVideo })}
        onMasterGainChange={(db) => dispatchAudio({ type: 'setMasterDb', db })}
        onMasterMuteChange={(muted) => dispatchAudio({ type: 'setMasterMuted', muted })}
        monitor={{ on: monitor, onChange: (on) => dispatchAudio({ type: 'setMonitor', on }) }}
      />
    </aside>
  )
}
