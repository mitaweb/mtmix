// Trạng thái sản xuất (switcher) + reducer thuần. Không phụ thuộc React/zustand/DOM.

import {
  OVERLAY_COUNT,
  type InputConfig,
  type InputKind,
  type OverlaySlot,
  type TransitionType
} from '@shared/types'
import { defaultExtraInput, type ExtraInputKind } from '@shared/inputKinds2'
import { REMOTE_KINDS, defaultRemoteInput, type RemoteInputKind } from '@shared/remoteInputs'
import { applyPlayback, type PlaybackCommand } from './playback'
import { isTabAction, pruneTabs, reduceTabs, type InputTab, type TabAction } from './tabs'

const EXTRA_KIND_SET: ReadonlySet<string> = new Set<ExtraInputKind>([
  'list',
  'audioFile',
  'audioDevice',
  'photos',
  'colorBars',
  'animatedImage',
  'virtual',
  'titleTemplate'
])

export type TimedKind = Exclude<TransitionType, 'cut'>

export interface TransitionState {
  kind: TimedKind
  fromId: string | null
  toId: string
  progress: number
  mode: 'auto' | 'manual'
  startedAt: number
  durationMs: number
}

export interface ProductionState {
  inputs: InputConfig[]
  previewId: string | null
  programId: string | null
  transition: TransitionState | null
  durationMs: number
  /** Loại transition mà T-bar kéo tay sẽ dùng (lần gần nhất khác cut). */
  tbarKind: TimedKind
  overlays: OverlaySlot[]
  /** Tab nhóm input do người dùng tạo. "Tất cả" là activeTabId === null. */
  tabs: InputTab[]
  activeTabId: string | null
}

export const DEFAULT_DURATION_MS = 500
export const MIN_DURATION_MS = 50
export const MAX_DURATION_MS = 10000

export function createInitialState(): ProductionState {
  return {
    inputs: [],
    previewId: null,
    programId: null,
    transition: null,
    durationMs: DEFAULT_DURATION_MS,
    tbarKind: 'fade',
    overlays: Array.from({ length: OVERLAY_COUNT }, () => ({ inputId: null, on: false })),
    tabs: [],
    activeTabId: null
  }
}

export type ProductionAction =
  | TabAction
  | { type: 'addInput'; input: InputConfig }
  | { type: 'removeInput'; id: string }
  | { type: 'renameInput'; id: string; name: string }
  | { type: 'reorderInput'; id: string; toIndex: number }
  | { type: 'updateInput'; id: string; patch: Partial<InputConfig> }
  | { type: 'restartVideo'; id: string }
  | { type: 'applyPlayback'; commands: PlaybackCommand[] }
  | { type: 'setPreview'; id: string }
  | { type: 'cut' }
  | { type: 'startTransition'; kind: TransitionType; now: number; durationMs?: number }
  | { type: 'quickPlay'; id: string; kind: TransitionType; now: number; durationMs?: number }
  | { type: 'transitionTick'; progress: number }
  | { type: 'completeTransition' }
  | { type: 'tbar'; position: number; now: number }
  | { type: 'setDuration'; ms: number }
  | { type: 'assignOverlay'; channel: number; inputId: string | null }
  | { type: 'toggleOverlay'; channel: number }
  | { type: 'toggleOverlayInput'; channel: number; inputId: string }
  | {
      type: 'loadProject'
      inputs: InputConfig[]
      overlays: OverlaySlot[]
      durationMs: number
      tbarKind: TimedKind
      tabs?: InputTab[]
    }

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n)
const validChannel = (c: number): boolean => Number.isInteger(c) && c >= 0 && c < OVERLAY_COUNT

/** Factory input mặc định; `extra` ghi đè các trường riêng của loại. */
export function makeInput(kind: InputKind, id: string, extra: Record<string, unknown> = {}): InputConfig {
  const input = makeInputRaw(kind, id, extra)
  // Mọi input mới luôn BẬT tiếng, 0 dB, nghe được ngay (không AFV); người dùng tự hạ bằng thanh âm lượng.
  return { ...input, audio: { ...input.audio, muted: false, gainDb: 0, followVideo: false }, ...('audio' in extra ? { audio: extra.audio } : {}) } as InputConfig
}

function makeInputRaw(kind: InputKind, id: string, extra: Record<string, unknown>): InputConfig {
  if (EXTRA_KIND_SET.has(kind)) {
    const d = defaultExtraInput(kind as ExtraInputKind, id, DEFAULT_NAMES[kind])
    return { ...d, ...extra } as InputConfig
  }
  if ((REMOTE_KINDS as readonly string[]).includes(kind)) {
    return { ...defaultRemoteInput(kind as RemoteInputKind, id), ...extra } as InputConfig
  }
  const common = {
    id,
    name: DEFAULT_NAMES[kind],
    audio: { gainDb: 0, muted: false, followVideo: false }
  }
  let specific: Record<string, unknown>
  switch (kind) {
    case 'color':
      specific = { color: '#1f2937' }
      break
    case 'image':
      specific = { path: '' }
      break
    case 'video':
      specific = { path: '', loop: true, playing: false, restartToken: 0, autoPlay: true, autoPause: true, autoRestart: false, inSec: 0, outSec: 0 }
      break
    case 'title':
      specific = {
        title: 'Tiêu đề',
        subtitle: 'Phụ đề',
        textColor: '#ffffff',
        accentColor: '#6366f1',
        backgroundColor: '#0b0d12',
        layout: 'lower-third'
      }
      break
    case 'camera':
      specific = { videoDeviceId: null, audioDeviceId: null }
      break
    case 'screen':
    default:
      specific = { sourceId: null, sourceName: null }
      break
  }
  return { kind, ...common, ...specific, ...extra } as InputConfig
}

export const DEFAULT_NAMES: Record<InputKind, string> = {
  color: 'Màu nền',
  image: 'Hình ảnh',
  video: 'Video',
  title: 'Tiêu đề',
  camera: 'Camera',
  screen: 'Màn hình',
  list: 'Danh sách phát',
  audioFile: 'Tệp âm thanh',
  audioDevice: 'Thiết bị âm thanh',
  photos: 'Ảnh trình chiếu',
  colorBars: 'Sọc màu',
  animatedImage: 'GIF / ảnh động',
  virtual: 'Input ảo',
  titleTemplate: 'Chữ chạy',
  stream: 'Luồng mạng',
  browser: 'Trình duyệt web',
  powerpoint: 'PowerPoint'
}

function completeTransition(s: ProductionState): ProductionState {
  const t = s.transition
  if (!t) return s
  return { ...s, transition: null, programId: t.toId, previewId: t.fromId ?? t.toId }
}

function swapCut(s: ProductionState): ProductionState {
  if (s.transition || !s.previewId) return s
  return { ...s, programId: s.previewId, previewId: s.programId ?? s.previewId }
}

function startTransition(
  s: ProductionState,
  kind: TransitionType,
  now: number,
  durationMs?: number
): ProductionState {
  if (s.transition || !s.previewId || s.previewId === s.programId) return s
  if (kind === 'cut') return swapCut(s)
  const d = clampDuration(durationMs ?? s.durationMs)
  return {
    ...s,
    tbarKind: kind,
    transition: {
      kind,
      fromId: s.programId,
      toId: s.previewId,
      progress: 0,
      mode: 'auto',
      startedAt: now,
      durationMs: d
    }
  }
}

const clampDuration = (ms: number): number => Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(ms)))

export function productionReducer(s: ProductionState, a: ProductionAction): ProductionState {
  if (isTabAction(a)) return reduceTabs(s, a)
  switch (a.type) {
    case 'addInput': {
      if (s.inputs.some((i) => i.id === a.input.id)) return s
      return { ...s, inputs: [...s.inputs, a.input], previewId: s.previewId ?? a.input.id }
    }

    case 'removeInput': {
      if (!s.inputs.some((i) => i.id === a.id)) return s
      const touched = s.transition && (s.transition.fromId === a.id || s.transition.toId === a.id)
      return {
        ...s,
        inputs: s.inputs.filter((i) => i.id !== a.id),
        tabs: s.tabs.map((t) => (t.inputIds.includes(a.id) ? { ...t, inputIds: t.inputIds.filter((x) => x !== a.id) } : t)),
        previewId: s.previewId === a.id ? null : s.previewId,
        programId: s.programId === a.id ? null : s.programId,
        transition: touched ? null : s.transition,
        overlays: s.overlays.map((o) => (o.inputId === a.id ? { inputId: null, on: false } : o))
      }
    }

    case 'renameInput': {
      const name = a.name.trim()
      if (!name) return s
      return { ...s, inputs: s.inputs.map((i) => (i.id === a.id ? { ...i, name } : i)) }
    }

    case 'reorderInput': {
      const from = s.inputs.findIndex((i) => i.id === a.id)
      if (from < 0) return s
      const to = Math.max(0, Math.min(s.inputs.length - 1, a.toIndex))
      if (to === from) return s
      const inputs = s.inputs.slice()
      const [moved] = inputs.splice(from, 1)
      inputs.splice(to, 0, moved)
      return { ...s, inputs }
    }

    case 'updateInput': {
      // id và kind không bao giờ đổi qua patch.
      const { id: _id, kind: _kind, ...patch } = a.patch as Record<string, unknown>
      void _id
      void _kind
      return {
        ...s,
        inputs: s.inputs.map((i) => (i.id === a.id ? ({ ...i, ...patch } as InputConfig) : i))
      }
    }

    case 'restartVideo':
      return {
        ...s,
        inputs: s.inputs.map((i) =>
          i.id === a.id && i.kind === 'video' ? { ...i, restartToken: i.restartToken + 1, playing: true } : i
        )
      }

    case 'applyPlayback': {
      const inputs = applyPlayback(s.inputs, a.commands)
      return inputs === s.inputs ? s : { ...s, inputs }
    }

    case 'setPreview':
      if (s.transition || !s.inputs.some((i) => i.id === a.id)) return s
      return s.previewId === a.id ? s : { ...s, previewId: a.id }

    case 'cut':
      return swapCut(s)

    case 'startTransition':
      return startTransition(s, a.kind, a.now, a.durationMs)

    case 'quickPlay': {
      if (s.transition || !s.inputs.some((i) => i.id === a.id)) return s
      return startTransition({ ...s, previewId: a.id }, a.kind, a.now, a.durationMs)
    }

    case 'transitionTick': {
      const t = s.transition
      if (!t || t.mode !== 'auto') return s
      const progress = clamp01(a.progress)
      if (progress >= 1) return completeTransition(s)
      return { ...s, transition: { ...t, progress } }
    }

    case 'completeTransition':
      return completeTransition(s)

    case 'tbar': {
      const position = clamp01(a.position)
      const t = s.transition
      if (t) {
        if (t.mode !== 'manual') return s
        if (position >= 1) return completeTransition(s)
        if (position <= 0) return { ...s, transition: null }
        return { ...s, transition: { ...t, progress: position } }
      }
      if (position <= 0 || !s.previewId || s.previewId === s.programId) return s
      if (position >= 1) {
        return completeTransition({
          ...s,
          transition: {
            kind: s.tbarKind,
            fromId: s.programId,
            toId: s.previewId,
            progress: 1,
            mode: 'manual',
            startedAt: a.now,
            durationMs: s.durationMs
          }
        })
      }
      return {
        ...s,
        transition: {
          kind: s.tbarKind,
          fromId: s.programId,
          toId: s.previewId,
          progress: position,
          mode: 'manual',
          startedAt: a.now,
          durationMs: s.durationMs
        }
      }
    }

    case 'setDuration':
      return { ...s, durationMs: clampDuration(a.ms) }

    case 'assignOverlay': {
      if (!validChannel(a.channel)) return s
      if (a.inputId !== null && !s.inputs.some((i) => i.id === a.inputId)) return s
      return withOverlay(s, a.channel, { inputId: a.inputId, on: a.inputId === null ? false : s.overlays[a.channel].on })
    }

    case 'toggleOverlay': {
      if (!validChannel(a.channel)) return s
      const slot = s.overlays[a.channel]
      if (!slot.inputId) return s
      return withOverlay(s, a.channel, { ...slot, on: !slot.on })
    }

    case 'toggleOverlayInput': {
      if (!validChannel(a.channel) || !s.inputs.some((i) => i.id === a.inputId)) return s
      const slot = s.overlays[a.channel]
      const on = slot.inputId === a.inputId ? !slot.on : true
      return withOverlay(s, a.channel, { inputId: a.inputId, on })
    }

    case 'loadProject': {
      const ids = new Set(a.inputs.map((i) => i.id))
      const overlays = Array.from({ length: OVERLAY_COUNT }, (_, c) => {
        const o = a.overlays[c]
        return o && o.inputId && ids.has(o.inputId) ? { inputId: o.inputId, on: false } : { inputId: null, on: false }
      })
      return {
        ...createInitialState(),
        inputs: a.inputs,
        previewId: a.inputs[0]?.id ?? null,
        durationMs: clampDuration(a.durationMs),
        tbarKind: a.tbarKind,
        overlays,
        tabs: pruneTabs(a.tabs ?? [], ids)
      }
    }
  }
}

function withOverlay(s: ProductionState, channel: number, slot: OverlaySlot): ProductionState {
  return { ...s, overlays: s.overlays.map((o, i) => (i === channel ? slot : o)) }
}
