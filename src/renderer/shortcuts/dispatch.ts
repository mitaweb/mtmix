// Bộ điều phối chức năng phím tắt (thuần): ánh xạ Binding -> thao tác store / API.
// Dùng chung cho phím cục bộ (keydown) và phím toàn cục (IPC từ main). Mọi phụ thuộc đi qua ShortcutDeps nên test bằng store giả.

import { pickPptTarget, planKeyAction, type PptLiveCommand, type PptLiveState } from '@shared/pptLive'
import { ACTION_BY_ID, type Binding } from '@shared/shortcuts'
import type { OutputState } from '@shared/output'
import type { InputConfig, TransitionType } from '@shared/types'
import { withAudio, type AudioAction, type AudioState } from '../store/audio'
import { isOutputActive, type OutputKind } from '../store/outputs'
import type { ProductionAction, ProductionState } from '../store/production'

export interface ShortcutDeps {
  state(): { production: ProductionState; audio: AudioState; outputs: Record<OutputKind, OutputState> }
  dispatch(a: ProductionAction): void
  dispatchAudio(a: AudioAction): void
  now(): number
  /** Tua media của input `id` theo `deltaSec` (âm = lùi). false nếu source chưa sẵn sàng / không tua được. */
  seekBy(id: string, deltaSec: number): boolean
  ppt: { stateOf(id: string): PptLiveState | undefined; send(id: string, cmd: PptLiveCommand): void }
  project: { save(saveAs: boolean): void; open(): void; openSettings(): void }
  output: { start(kind: OutputKind): void; stop(kind: OutputKind): void; openWindow(): void; closeWindow(): void }
}

type Playable = Extract<InputConfig, { kind: 'video' | 'list' }>
const isPlayable = (i: InputConfig | undefined): i is Playable => !!i && (i.kind === 'video' || i.kind === 'list')

const isSeekable = (i: InputConfig | undefined): boolean => !!i && (i.kind === 'video' || i.kind === 'list' || i.kind === 'audioFile')

const TIMED: Record<string, TransitionType> = { fade: 'fade', wipe: 'wipe', slide: 'slide', zoom: 'zoom' }

/**
 * Chạy một phím tắt. Trả về true nếu chức năng "có tác dụng" (phím đã được xử lý, nên chặn hành vi mặc định);
 * false nếu không áp dụng được (input đã xoá, không có PowerPoint đang chiếu...): để phím đi tiếp như bình thường.
 */
export function runBinding(b: Binding, d: ShortcutDeps): boolean {
  const def = ACTION_BY_ID[b.action]
  if (!def) return false
  const { production: p, audio } = d.state()
  const value = b.value ?? def.value?.def ?? 1
  const byId = (id: string | undefined): InputConfig | undefined => (id ? p.inputs.find((i) => i.id === id) : undefined)
  const bound = (): InputConfig | undefined => byId(b.inputRef)
  const byIndex = (): InputConfig | undefined => p.inputs[Math.floor(value) - 1]

  const direct = (input: InputConfig | undefined, kind: TransitionType): boolean => {
    if (!input || input.id === p.programId) return false
    d.dispatch({ type: 'quickPlay', id: input.id, kind, now: d.now() })
    return true
  }

  switch (b.action) {
    // ---- Chuyển cảnh
    case 'cut':
      d.dispatch({ type: 'cut' })
      return true
    case 'fade':
    case 'wipe':
    case 'slide':
    case 'zoom':
      d.dispatch({ type: 'startTransition', kind: TIMED[b.action], now: d.now() })
      return true
    case 'transitionDefault':
      d.dispatch({ type: 'startTransition', kind: p.tbarKind, now: d.now() })
      return true
    case 'tbarZero':
      d.dispatch({ type: 'tbar', position: 0, now: d.now() })
      return true
    case 'tbarFull':
      d.dispatch({ type: 'tbar', position: 1, now: d.now() })
      return true

    // ---- Preview / Program
    case 'previewN':
    case 'previewInput': {
      const input = b.action === 'previewN' ? byIndex() : bound()
      if (!input) return false
      d.dispatch({ type: 'setPreview', id: input.id })
      return true
    }
    case 'cutN':
      return direct(byIndex(), 'cut')
    case 'fadeN':
      return direct(byIndex(), 'fade')
    case 'cutInput':
      return direct(bound(), 'cut')
    case 'fadeInput':
      return direct(bound(), 'fade')

    // ---- Overlay
    case 'overlayToggle':
    case 'overlayOn':
    case 'overlayOff': {
      const channel = Math.floor(value) - 1
      const slot = p.overlays[channel]
      if (!slot || !slot.inputId) return false
      if (b.action === 'overlayToggle' || (b.action === 'overlayOn') === !slot.on) d.dispatch({ type: 'toggleOverlay', channel })
      return true
    }
    case 'overlayInputToggle':
    case 'overlayInputOn':
    case 'overlayInputOff': {
      const input = bound()
      const channel = Math.floor(value) - 1
      const slot = p.overlays[channel]
      if (!input || !slot) return false
      const here = slot.inputId === input.id && slot.on
      if (b.action === 'overlayInputToggle' || (b.action === 'overlayInputOn' ? !here : here)) {
        d.dispatch({ type: 'toggleOverlayInput', channel, inputId: input.id })
      }
      return true
    }

    // ---- PowerPoint
    case 'pptNext':
    case 'pptPrev':
    case 'pptFirst':
    case 'pptLast':
    case 'pptBlack': {
      const target = pickPptTarget(p.inputs, p.programId, p.previewId, d.ppt.stateOf)
      if (!target) return false
      const st = d.ppt.stateOf(target)
      const cmd: PptLiveCommand =
        b.action === 'pptNext' ? planKeyAction('next', st)
        : b.action === 'pptPrev' ? planKeyAction('previous', st)
        : b.action === 'pptBlack' ? planKeyAction('black', st)
        : { cmd: b.action === 'pptFirst' ? 'first' : 'last' }
      d.ppt.send(target, cmd)
      return true
    }

    // ---- Âm thanh
    case 'masterMuteToggle':
      d.dispatchAudio({ type: 'setMasterMuted', muted: !audio.master.muted })
      return true
    case 'masterMute':
      d.dispatchAudio({ type: 'setMasterMuted', muted: true })
      return true
    case 'masterUnmute':
      d.dispatchAudio({ type: 'setMasterMuted', muted: false })
      return true
    case 'masterVolUp':
    case 'masterVolDown':
      d.dispatchAudio({ type: 'setMasterDb', db: audio.master.db + (b.action === 'masterVolUp' ? value : -value) })
      return true
    case 'inputMuteToggle':
    case 'inputMute':
    case 'inputUnmute': {
      const input = bound()
      if (!input) return false
      const muted = b.action === 'inputMuteToggle' ? !input.audio.muted : b.action === 'inputMute'
      d.dispatch({ type: 'updateInput', id: input.id, patch: withAudio(input, { muted }) })
      return true
    }

    // ---- Ghi / Stream / Output
    case 'recordStart':
    case 'recordStop':
    case 'recordToggle':
    case 'streamStart':
    case 'streamStop':
    case 'streamToggle': {
      const kind: OutputKind = b.action.startsWith('record') ? 'record' : 'stream'
      const active = isOutputActive(d.state().outputs[kind].status)
      const verb = b.action.endsWith('Toggle') ? (active ? 'stop' : 'start') : b.action.endsWith('Start') ? 'start' : 'stop'
      if (verb === 'start') {
        if (!active) d.output.start(kind)
      }
      else if (active) d.output.stop(kind)
      return true
    }
    case 'outputOpen':
      d.output.openWindow()
      return true
    case 'outputClose':
      d.output.closeWindow()
      return true

    // ---- Dự án / giao diện
    case 'save':
      d.project.save(false)
      return true
    case 'saveAs':
      d.project.save(true)
      return true
    case 'open':
      d.project.open()
      return true
    case 'openSettings':
      d.project.openSettings()
      return true
    case 'tabNext':
      d.dispatch({ type: 'cycleTab', dir: 1 })
      return true
    case 'tabPrev':
      d.dispatch({ type: 'cycleTab', dir: -1 })
      return true
  }

  // ---- Phát media / danh sách phát: mediaXxx{Program|Preview|Input}, playlistXxx{...}
  const m = /^(media(?:Play|Pause|Toggle|Restart|Forward|Back)|playlist(?:Next|Prev))(Program|Preview|Input)$/.exec(b.action)
  if (!m) return false
  const input = m[2] === 'Program' ? byId(p.programId ?? undefined) : m[2] === 'Preview' ? byId(p.previewId ?? undefined) : bound()
  if (m[1].startsWith('playlist')) {
    if (!input || input.kind !== 'list') return false
    d.dispatch({ type: 'updateInput', id: input.id, patch: { cmd: m[1] === 'playlistNext' ? 'next' : 'prev', cmdToken: input.cmdToken + 1 } as Partial<InputConfig> })
    return true
  }
  if (m[1] === 'mediaForward' || m[1] === 'mediaBack') {
    if (!input || !isSeekable(input)) return false
    return d.seekBy(input.id, m[1] === 'mediaForward' ? value : -value)
  }
  if (!isPlayable(input)) return false
  const action = m[1] === 'mediaPlay' ? 'play' : m[1] === 'mediaPause' ? 'pause' : m[1] === 'mediaRestart' ? 'restart' : input.playing ? 'pause' : 'play'
  d.dispatch({ type: 'applyPlayback', commands: [{ id: input.id, action }] })
  return true
}
