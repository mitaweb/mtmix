// File dự án .mtmix (JSON). Thuần: không đụng DOM/IPC.

import { normalizeWindow } from '@shared/timeline'
import { defaultTitleTemplate, type TitleTemplateKind } from '@shared/inputKinds2'
import { OVERLAY_COUNT, type InputConfig, type InputKind, type OverlaySlot } from '@shared/types'
import { gainToDb } from '../engine/audio/math'
import { normalizeDb, type AudioState } from './audio'
import { sanitizeTabs, type InputTab } from './tabs'
import { DEFAULT_DURATION_MS, makeInput, type ProductionState, type TimedKind } from './production'

export const PROJECT_VERSION = 1
const KINDS: InputKind[] = [
  'camera',
  'screen',
  'video',
  'image',
  'color',
  'title',
  'list',
  'audioFile',
  'audioDevice',
  'photos',
  'colorBars',
  'animatedImage',
  'virtual',
  'titleTemplate',
  'stream',
  'browser',
  'powerpoint'
]
const TEMPLATES: TitleTemplateKind[] = ['ticker', 'clock', 'countdown', 'scoreboard']

/** Giá trị hợp lệ của các trường liệt kê (khoá "kind.field"). */
const ENUMS: Record<string, readonly string[]> = {
  'list.cmd': ['next', 'prev', 'jump'],
  'photos.cmd': ['next', 'prev'],
  'animatedImage.mode': ['animated', 'sequence'],
  'stream.protocol': ['rtmp', 'srt', 'rtsp', 'hls', 'udp', 'http'],
  'stream.mode': ['pull', 'listen'],
  'powerpoint.mode': ['live', 'static'],
  'titleTemplate.template': TEMPLATES,
  'titleTemplate.position': ['bottom', 'top'],
  'titleTemplate.format': ['HH:mm:ss', 'HH:mm', 'hh:mm:ss A', 'hh:mm A'],
  'titleTemplate.clockMode': ['up', 'down'],
  'title.layout': ['lower-third', 'center']
}
/** Trường mặc định null: kiểu giá trị khi khác null. */
const NULLABLE_TYPE: Record<string, 'string' | 'number'> = { utcOffsetMinutes: 'number' }
/** Cờ "đang chạy" luôn về false khi nạp dự án (không tự phát / tự đếm khi mở file). */
const RUNTIME_OFF: Record<string, readonly string[]> = {
  video: ['playing'],
  list: ['playing'],
  photos: ['playing'],
  titleTemplate: ['playing', 'running', 'clockRunning']
}
const NUM_RECT = ['x', 'y', 'w', 'h'] as const
const TIMED: TimedKind[] = ['fade', 'wipe', 'slide', 'zoom']

export interface ProjectExtras {
  /** Không bao giờ ghi stream key vào file. */
  stream: { url: string; bitrateKbps: number }
  /** Master của mixer. */
  audio?: AudioState['master']
}

export interface ProjectData {
  inputs: InputConfig[]
  overlays: OverlaySlot[]
  durationMs: number
  tbarKind: TimedKind
  tabs: InputTab[]
  stream: { url: string; bitrateKbps: number } | null
  masterAudio: Partial<AudioState['master']> | null
}

export type ParseResult = { ok: true; project: ProjectData } | { ok: false; error: string }

export function serializeProject(s: ProductionState, extras: ProjectExtras): string {
  return JSON.stringify(
    {
      app: 'MTMix',
      version: PROJECT_VERSION,
      inputs: s.inputs,
      overlays: s.overlays,
      tabs: s.tabs,
      transition: { durationMs: s.durationMs, tbarKind: s.tbarKind },
      audio: { master: extras.audio ?? { db: 0, muted: false } },
      stream: { url: extras.stream.url, bitrateKbps: extras.stream.bitrateKbps }
    },
    null,
    2
  )
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** gainDb mới; tệp cũ có `volume` 0..1 thì đổi sang dB. */
function parseGainDb(a: Record<string, unknown>): number {
  if (typeof a.gainDb === 'number') return normalizeDb(a.gainDb)
  if (typeof a.volume === 'number') return normalizeDb(gainToDb(Math.min(1, Math.max(0, a.volume))))
  return 0
}

function sanitizeInput(raw: unknown): InputConfig | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !KINDS.includes(raw.kind as InputKind)) return null
  const kind = raw.kind as InputKind
  let base: Record<string, unknown>
  if (kind === 'titleTemplate') {
    const t = TEMPLATES.includes(raw.template as TitleTemplateKind) ? (raw.template as TitleTemplateKind) : 'ticker'
    base = defaultTitleTemplate(t, raw.id, 'Tiêu đề') as unknown as Record<string, unknown>
  } else {
    base = makeInput(kind, raw.id) as unknown as Record<string, unknown>
  }
  const merged: Record<string, unknown> = { ...base }
  // Chỉ nhận các khoá đã biết của loại này (theo mặc định) để bỏ rác.
  for (const key of Object.keys(base)) {
    if (key === 'audio' || !(key in raw)) continue
    const def = base[key]
    const val = raw[key]
    if (def === null) {
      const want = NULLABLE_TYPE[key] ?? 'string'
      if (val === null || typeof val === want) merged[key] = val
    } else if (Array.isArray(def)) {
      if (Array.isArray(val)) merged[key] = val.filter((x): x is string => typeof x === 'string')
    } else if (isObj(def)) {
      if (isObj(val)) {
        const rect: Record<string, unknown> = { ...def }
        for (const k of NUM_RECT) if (typeof val[k] === 'number' && Number.isFinite(val[k])) rect[k] = val[k]
        merged[key] = rect
      }
    } else if (typeof val === typeof def) {
      const allowed = ENUMS[`${kind}.${key}`]
      if (!allowed || allowed.includes(val as string)) merged[key] = val
    }
  }
  for (const key of RUNTIME_OFF[kind] ?? []) if (key in merged) merged[key] = false
  if (kind === 'video' || kind === 'audioFile') {
    const w = normalizeWindow(merged.inSec, merged.outSec)
    merged.inSec = w.inSec
    merged.outSec = w.outSec
  }
  if (kind === 'list') {
    merged.cmdIndex = 0
    const n = (merged.paths as string[]).length
    merged.index = Math.min(Math.max(0, Math.trunc(Number(merged.index)) || 0), Math.max(0, n - 1))
  }
  if (isObj(raw.audio)) {
    const a = raw.audio
    merged.audio = {
      gainDb: parseGainDb(a),
      muted: a.muted === true,
      followVideo: a.followVideo === true
    }
  }
  return merged as unknown as InputConfig
}

export function parseProject(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Tệp dự án không hợp lệ (không đọc được JSON).' }
  }
  if (!isObj(raw) || raw.app !== 'MTMix') return { ok: false, error: 'Đây không phải tệp dự án MTMix.' }
  if (typeof raw.version !== 'number' || raw.version > PROJECT_VERSION) {
    return { ok: false, error: 'Tệp dự án được tạo bởi phiên bản MTMix mới hơn.' }
  }

  const inputs = (Array.isArray(raw.inputs) ? raw.inputs : [])
    .map(sanitizeInput)
    .filter((i): i is InputConfig => i !== null)

  const tabs = sanitizeTabs(raw.tabs, new Set(inputs.map((i) => i.id)))

  const rawOverlays = Array.isArray(raw.overlays) ? raw.overlays : []
  const overlays: OverlaySlot[] = Array.from({ length: OVERLAY_COUNT }, (_, c) => {
    const o = rawOverlays[c]
    return isObj(o) && typeof o.inputId === 'string' ? { inputId: o.inputId, on: o.on === true } : { inputId: null, on: false }
  })

  const t = isObj(raw.transition) ? raw.transition : {}
  const durationMs = typeof t.durationMs === 'number' ? t.durationMs : DEFAULT_DURATION_MS
  const tbarKind = TIMED.includes(t.tbarKind as TimedKind) ? (t.tbarKind as TimedKind) : 'fade'

  const st = isObj(raw.stream) ? raw.stream : null
  const stream =
    st && typeof st.url === 'string' && typeof st.bitrateKbps === 'number'
      ? { url: st.url, bitrateKbps: st.bitrateKbps }
      : null

  const au = isObj(raw.audio) && isObj(raw.audio.master) ? raw.audio.master : null
  const masterAudio = au
    ? { ...(typeof au.db === 'number' ? { db: au.db } : {}), muted: au.muted === true }
    : null

  return { ok: true, project: { inputs, overlays, durationMs, tbarKind, tabs, stream, masterAudio } }
}
