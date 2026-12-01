// Trạng thái âm thanh cấp ứng dụng (master + nghe thử) và các hàm thuần liên quan. Không phụ thuộc DOM/Web Audio.

import type { InputAudio, InputConfig } from '@shared/types'
import { FADER_FLOOR_DB, MAX_FADER_DB, dbToPos, posToDb } from '../engine/audio/math'
import type { ProductionState } from './production'

export interface AudioState {
  master: { db: number; muted: boolean }
  /** Nghe thử program qua loa cục bộ. Mặc định tắt (tránh hú). */
  monitor: boolean
}

export const DEFAULT_AUDIO_STATE: AudioState = { master: { db: 0, muted: false }, monitor: false }

export type AudioAction =
  | { type: 'setMasterDb'; db: number }
  | { type: 'setMasterMuted'; muted: boolean }
  | { type: 'setMonitor'; on: boolean }
  | { type: 'loadAudio'; audio: Partial<AudioState['master']> | null }

/** dB hữu hạn trong [FADER_FLOOR_DB, MAX_FADER_DB] (để lưu được vào JSON; -90 = im lặng). */
export function normalizeDb(db: number): number {
  if (Number.isNaN(db)) return FADER_FLOOR_DB
  return Math.min(MAX_FADER_DB, Math.max(FADER_FLOOR_DB, db))
}

/** dB lưu trong store -> dB cho mixer / fader (sàn = -Infinity). */
export function toMixerDb(db: number): number {
  return db <= FADER_FLOOR_DB ? -Infinity : Math.min(MAX_FADER_DB, db)
}

/** Slider 0..100 của ô input dùng cùng luật fader với mixer. */
export function sliderToDb(value: number): number {
  return normalizeDb(posToDb(Math.min(100, Math.max(0, value)) / 100))
}
export function dbToSlider(db: number): number {
  return Math.round(dbToPos(toMixerDb(db)) * 100)
}

export function audioReducer(s: AudioState, a: AudioAction): AudioState {
  switch (a.type) {
    case 'setMasterDb': {
      const db = normalizeDb(a.db)
      return db === s.master.db ? s : { ...s, master: { ...s.master, db } }
    }
    case 'setMasterMuted':
      return a.muted === s.master.muted ? s : { ...s, master: { ...s.master, muted: a.muted } }
    case 'setMonitor':
      return a.on === s.monitor ? s : { ...s, monitor: a.on }
    case 'loadAudio': {
      const m = a.audio ?? {}
      return {
        ...s,
        master: {
          db: typeof m.db === 'number' ? normalizeDb(m.db) : 0,
          muted: m.muted === true
        }
      }
    }
  }
}

/** Patch cho action `updateInput` để đổi một phần cấu hình âm thanh của input. */
export function withAudio(input: InputConfig, patch: Partial<InputAudio>): Partial<InputConfig> {
  const next: InputAudio = { ...input.audio, ...patch }
  if (patch.gainDb !== undefined) next.gainDb = normalizeDb(patch.gainDb)
  return { audio: next }
}

/**
 * Input nào hiện kênh trong mixer: video, màn hình, danh sách phát, tệp / thiết bị âm thanh, luồng mạng;
 * camera chỉ khi đã chọn thiết bị tiếng; sọc màu chỉ khi bật tiếng bíp.
 * (Router chỉ nối thật khi source đã có audioSource — kể cả xuất hiện muộn.)
 */
export function hasAudioChannel(i: InputConfig): boolean {
  switch (i.kind) {
    case 'video':
    case 'screen':
    case 'list':
    case 'audioFile':
    case 'audioDevice':
    case 'stream':
    case 'browser':
      return true
    case 'camera':
      return i.audioDeviceId !== null
    case 'colorBars':
      return i.tone
    default:
      return false
  }
}

/**
 * Các input đang "lên sóng" cho AFV: Program, cả hai đầu khi đang transition,
 * và input của các kênh overlay đang bật.
 */
export function computeOnAir(p: ProductionState): string[] {
  const ids = new Set<string>()
  if (p.programId) ids.add(p.programId)
  if (p.transition) {
    if (p.transition.fromId) ids.add(p.transition.fromId)
    ids.add(p.transition.toId)
  }
  for (const o of p.overlays) if (o.on && o.inputId) ids.add(o.inputId)
  return [...ids]
}
