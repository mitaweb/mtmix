// Nối store <-> AudioMixer: một mixer duy nhất, kênh cho video / camera (có micro) / màn hình,
// đẩy gain/mute/AFV/master/nghe thử, và setOnAir sau mỗi thay đổi Program / transition / overlay.

import type { InputAudio } from '@shared/types'
import { computeOnAir, hasAudioChannel, toMixerDb } from '../../store/audio'
import { useStore } from '../../store/useStore'
import type { InputSource } from '../sources'
import { AudioMixer, type AudioSource } from './AudioMixer'

let mixer: AudioMixer | null = null

/** Mixer duy nhất của ứng dụng (tạo khi cần; sống suốt phiên để stream ghi hình vẫn trỏ đúng `output`). */
export function getMixer(): AudioMixer {
  if (!mixer) mixer = new AudioMixer()
  return mixer
}

const POLL_MS = 500 // camera/màn hình mở bất đồng bộ: kiểm tra audio track đã sẵn sàng chưa

interface Applied {
  source: AudioSource
  audio: InputAudio | null
}

export function startAudioRouter(getSource: (id: string) => InputSource | undefined): () => void {
  const m = getMixer()
  const applied = new Map<string, Applied>()
  let lastAudioState: unknown = null
  let lastOnAirKey: string | null = null

  const removeApplied = (id: string): void => {
    m.removeChannel(id)
    applied.delete(id)
  }

  const reconcile = (): void => {
    const st = useStore.getState()
    const live = new Set<string>()

    for (const input of st.production.inputs) {
      if (!hasAudioChannel(input)) continue
      live.add(input.id)
      const src = getSource(input.id)
      const audioSource = src?.audioSource ?? null
      let cur = applied.get(input.id)
      if (!audioSource) {
        if (cur) removeApplied(input.id)
        continue
      }
      if (!cur || cur.source !== audioSource) {
        m.addChannel(input.id, audioSource)
        if (!m.hasChannel(input.id)) continue // chưa có audio track
        src?.onAudioRouted?.()
        cur = { source: audioSource, audio: null }
        applied.set(input.id, cur)
        lastOnAirKey = null // kênh mới: áp lại AFV
      }
      if (cur.audio !== input.audio) {
        cur.audio = input.audio
        m.setGain(input.id, toMixerDb(input.audio.gainDb))
        m.setMute(input.id, input.audio.muted)
        m.setAudioFollowsVideo(input.id, input.audio.followVideo)
      }
    }
    for (const id of [...applied.keys()]) if (!live.has(id)) removeApplied(id)

    if (st.audio !== lastAudioState) {
      lastAudioState = st.audio
      m.setMasterGain(toMixerDb(st.audio.master.db))
      m.setMasterMute(st.audio.master.muted)
      m.setMonitor(st.audio.monitor)
    }

    const onAir = computeOnAir(st.production)
    const key = onAir.slice().sort().join('|')
    if (key !== lastOnAirKey) {
      lastOnAirKey = key
      m.setOnAir(onAir)
    }
  }

  reconcile()
  const unsubscribe = useStore.subscribe((s, prev) => {
    if (s.production !== prev.production || s.audio !== prev.audio) reconcile()
  })
  const timer = setInterval(reconcile, POLL_MS)

  // AudioContext cần cử chỉ người dùng để chạy (phòng khi cờ autoplay không có hiệu lực).
  const resume = (): void => {
    void m.resume().then(() => {
      if (m.context.state === 'running') {
        window.removeEventListener('pointerdown', resume, true)
        window.removeEventListener('keydown', resume, true)
      }
    })
  }
  window.addEventListener('pointerdown', resume, true)
  window.addEventListener('keydown', resume, true)
  void m.resume().catch(() => undefined)

  return () => {
    clearInterval(timer)
    unsubscribe()
    window.removeEventListener('pointerdown', resume, true)
    window.removeEventListener('keydown', resume, true)
    for (const id of [...applied.keys()]) removeApplied(id)
  }
}
