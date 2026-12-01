import { describe, expect, it } from 'vitest'
import type { PptLiveCommand, PptLiveState } from '@shared/pptLive'
import type { Binding } from '@shared/shortcuts'
import type { InputConfig } from '@shared/types'
import { DEFAULT_AUDIO_STATE, audioReducer, type AudioAction, type AudioState } from '../store/audio'
import { IDLE_OUTPUT, type OutputKind } from '../store/outputs'
import { createInitialState, makeInput, productionReducer, type ProductionAction, type ProductionState } from '../store/production'
import { runBinding, type ShortcutDeps } from './dispatch'

function fake(inputs: InputConfig[], opts: { ppt?: Record<string, PptLiveState> } = {}) {
  let production: ProductionState = productionReducer(createInitialState(), {
    type: 'loadProject',
    inputs,
    overlays: [],
    durationMs: 500,
    tbarKind: 'fade'
  })
  let audio: AudioState = DEFAULT_AUDIO_STATE
  const outputs = { record: IDLE_OUTPUT, stream: IDLE_OUTPUT }
  const calls: string[] = []
  const sent: { id: string; cmd: PptLiveCommand }[] = []
  const seeks: { id: string; delta: number }[] = []
  const deps: ShortcutDeps = {
    state: () => ({ production, audio, outputs }),
    dispatch: (a: ProductionAction) => {
      production = productionReducer(production, a)
    },
    dispatchAudio: (a: AudioAction) => {
      audio = audioReducer(audio, a)
    },
    now: () => 1000,
    seekBy: (id, delta) => {
      seeks.push({ id, delta })
      return true
    },
    ppt: { stateOf: (id) => opts.ppt?.[id], send: (id, cmd) => void sent.push({ id, cmd }) },
    project: {
      save: (as) => void calls.push(as ? 'saveAs' : 'save'),
      open: () => void calls.push('open'),
      openSettings: () => void calls.push('settings')
    },
    output: {
      start: (k: OutputKind) => void calls.push(`start:${k}`),
      stop: (k: OutputKind) => void calls.push(`stop:${k}`),
      openWindow: () => void calls.push('openWindow'),
      closeWindow: () => void calls.push('closeWindow')
    }
  }
  return { deps, get production() { return production }, get audio() { return audio }, calls, sent, seeks }
}

const audioFile = (id: string): InputConfig => makeInput('audioFile', id, { name: id })
const color = (id: string, name = id): InputConfig => makeInput('color', id, { name })
const video = (id: string): InputConfig => makeInput('video', id, { name: id, path: 'x.mp4' })
const list = (id: string): InputConfig => makeInput('list', id, { name: id })
const ppt = (id: string): InputConfig => makeInput('powerpoint', id, { name: id })
const bind = (action: Binding['action'], extra: Partial<Binding> = {}): Binding => ({ id: 'b', keys: 'X', action, ...extra })
const pptState = (id: string, over: Partial<PptLiveState> = {}): PptLiveState => ({
  id, state: 'running', slide: 2, count: 10, clickIndex: 0, clickCount: 0, title: '', hwnd: 1, ...over
})

describe('transitions', () => {
  it('cut swaps preview and program', () => {
    const f = fake([color('a'), color('b')])
    f.deps.dispatch({ type: 'setPreview', id: 'b' })
    expect(runBinding(bind('cut'), f.deps)).toBe(true)
    expect(f.production.programId).toBe('b')
  })
  it('fade / wipe / slide / zoom start the matching timed transition', () => {
    for (const k of ['fade', 'wipe', 'slide', 'zoom'] as const) {
      const f = fake([color('a'), color('b')])
      f.deps.dispatch({ type: 'setPreview', id: 'b' })
      runBinding(bind(k), f.deps)
      expect(f.production.transition).toMatchObject({ kind: k, toId: 'b', startedAt: 1000 })
    }
  })
  it('transitionDefault uses the last timed kind (T-bar kind)', () => {
    const f = fake([color('a'), color('b')])
    f.deps.dispatch({ type: 'setPreview', id: 'b' })
    runBinding(bind('transitionDefault'), f.deps)
    expect(f.production.transition?.kind).toBe('fade')
  })
  it('tbarFull completes and tbarZero cancels a manual transition', () => {
    const f = fake([color('a'), color('b')])
    f.deps.dispatch({ type: 'setPreview', id: 'b' })
    f.deps.dispatch({ type: 'tbar', position: 0.4, now: 1 })
    expect(f.production.transition?.mode).toBe('manual')
    runBinding(bind('tbarZero'), f.deps)
    expect(f.production.transition).toBeNull()
    f.deps.dispatch({ type: 'tbar', position: 0.4, now: 1 })
    runBinding(bind('tbarFull'), f.deps)
    expect(f.production.transition).toBeNull()
    expect(f.production.programId).toBe('b')
  })
})

describe('preview / program', () => {
  it('previewN uses the 1-based position and ignores a missing input', () => {
    const f = fake([color('a'), color('b'), color('c')])
    expect(runBinding(bind('previewN', { value: 3 }), f.deps)).toBe(true)
    expect(f.production.previewId).toBe('c')
    expect(runBinding(bind('previewN', { value: 9 }), f.deps)).toBe(false)
    expect(f.production.previewId).toBe('c')
  })
  it('cutN / fadeN send input N straight to Program', () => {
    const f = fake([color('a'), color('b'), color('c')])
    runBinding(bind('cutN', { value: 3 }), f.deps)
    expect(f.production.programId).toBe('c')
    runBinding(bind('fadeN', { value: 2 }), f.deps)
    expect(f.production.transition).toMatchObject({ kind: 'fade', toId: 'b' })
  })
  it('per-input bindings follow the input id, not its position', () => {
    const f = fake([color('a'), color('b'), color('c')])
    f.deps.dispatch({ type: 'reorderInput', id: 'c', toIndex: 0 })
    runBinding(bind('previewInput', { inputRef: 'c' }), f.deps)
    expect(f.production.previewId).toBe('c')
    runBinding(bind('cutInput', { inputRef: 'b' }), f.deps)
    expect(f.production.programId).toBe('b')
    runBinding(bind('fadeInput', { inputRef: 'a' }), f.deps)
    expect(f.production.transition).toMatchObject({ kind: 'fade', toId: 'a' })
  })
  it('a deleted input does nothing and reports not handled', () => {
    const f = fake([color('a'), color('b')])
    const before = f.production
    for (const a of ['previewInput', 'cutInput', 'fadeInput', 'mediaPlayInput', 'inputMute', 'overlayInputToggle'] as const) {
      expect(runBinding(bind(a, { inputRef: 'gone', value: 1 }), f.deps), a).toBe(false)
    }
    expect(f.production).toBe(before)
  })
  it('does not re-cut the input that is already on Program', () => {
    const f = fake([color('a'), color('b')])
    f.deps.dispatch({ type: 'setPreview', id: 'b' })
    f.deps.dispatch({ type: 'cut' })
    expect(runBinding(bind('cutInput', { inputRef: 'b' }), f.deps)).toBe(false)
  })
})

describe('overlays', () => {
  it('toggle / on / off a channel (value = channel 1-4)', () => {
    const f = fake([color('a')])
    f.deps.dispatch({ type: 'assignOverlay', channel: 1, inputId: 'a' })
    runBinding(bind('overlayToggle', { value: 2 }), f.deps)
    expect(f.production.overlays[1].on).toBe(true)
    runBinding(bind('overlayOn', { value: 2 }), f.deps)
    expect(f.production.overlays[1].on).toBe(true)
    runBinding(bind('overlayOff', { value: 2 }), f.deps)
    expect(f.production.overlays[1].on).toBe(false)
    runBinding(bind('overlayOff', { value: 2 }), f.deps)
    expect(f.production.overlays[1].on).toBe(false)
  })
  it('overlay with a specific input assigns it and turns on / off', () => {
    const f = fake([color('a'), color('b')])
    runBinding(bind('overlayInputOn', { inputRef: 'b', value: 3 }), f.deps)
    expect(f.production.overlays[2]).toEqual({ inputId: 'b', on: true })
    runBinding(bind('overlayInputOn', { inputRef: 'b', value: 3 }), f.deps)
    expect(f.production.overlays[2].on).toBe(true)
    runBinding(bind('overlayInputOff', { inputRef: 'b', value: 3 }), f.deps)
    expect(f.production.overlays[2].on).toBe(false)
    runBinding(bind('overlayInputToggle', { inputRef: 'a', value: 3 }), f.deps)
    expect(f.production.overlays[2]).toEqual({ inputId: 'a', on: true })
  })
})

describe('media', () => {
  it('play / pause / toggle / restart the input on Program, Preview or a specific input', () => {
    const f = fake([video('v1'), video('v2')])
    const v1 = (): InputConfig => f.production.inputs.find((i) => i.id === 'v1')!
    f.deps.dispatch({ type: 'setPreview', id: 'v2' })
    f.deps.dispatch({ type: 'cut' }) // program v2
    f.deps.dispatch({ type: 'setPreview', id: 'v1' })
    runBinding(bind('mediaPlayPreview'), f.deps)
    expect((v1() as { playing: boolean }).playing).toBe(true)
    runBinding(bind('mediaPausePreview'), f.deps)
    expect((v1() as { playing: boolean }).playing).toBe(false)
    runBinding(bind('mediaToggleInput', { inputRef: 'v1' }), f.deps)
    expect((v1() as { playing: boolean }).playing).toBe(true)
    const tok = (v1() as { restartToken: number }).restartToken
    runBinding(bind('mediaRestartInput', { inputRef: 'v1' }), f.deps)
    expect((v1() as { restartToken: number }).restartToken).toBe(tok + 1)
    runBinding(bind('mediaPlayProgram'), f.deps)
    expect((f.production.inputs.find((i) => i.id === 'v2') as { playing: boolean }).playing).toBe(true)
  })
  it('does nothing for a non-media input', () => {
    const f = fake([color('a'), color('b')])
    expect(runBinding(bind('mediaPlayPreview'), f.deps)).toBe(false)
  })
  it('playlist next / prev bumps the command token of a list input', () => {
    const f = fake([list('l')])
    const l = (): { cmd: string; cmdToken: number } => f.production.inputs[0] as never
    const t0 = l().cmdToken
    runBinding(bind('playlistNextInput', { inputRef: 'l' }), f.deps)
    expect(l()).toMatchObject({ cmd: 'next', cmdToken: t0 + 1 })
    runBinding(bind('playlistPrevPreview'), f.deps)
    expect(l()).toMatchObject({ cmd: 'prev', cmdToken: t0 + 2 })
  })
})

describe('tua media', () => {
  it('forward / back use the value as seconds (default 10) with the right sign', () => {
    const f = fake([video('v1'), video('v2')])
    f.deps.dispatch({ type: 'setPreview', id: 'v2' })
    f.deps.dispatch({ type: 'cut' }) // program v2
    f.deps.dispatch({ type: 'setPreview', id: 'v1' })
    expect(runBinding(bind('mediaForwardProgram'), f.deps)).toBe(true)
    expect(runBinding(bind('mediaBackProgram', { value: 25 }), f.deps)).toBe(true)
    expect(runBinding(bind('mediaForwardPreview', { value: 3 }), f.deps)).toBe(true)
    expect(runBinding(bind('mediaBackInput', { inputRef: 'v2' }), f.deps)).toBe(true)
    expect(f.seeks).toEqual([
      { id: 'v2', delta: 10 },
      { id: 'v2', delta: -25 },
      { id: 'v1', delta: 3 },
      { id: 'v2', delta: -10 }
    ])
  })
  it('works for lists and audio files, not for other kinds', () => {
    const f = fake([list('l'), audioFile('a'), color('c')])
    expect(runBinding(bind('mediaForwardInput', { inputRef: 'l' }), f.deps)).toBe(true)
    expect(runBinding(bind('mediaForwardInput', { inputRef: 'a' }), f.deps)).toBe(true)
    expect(runBinding(bind('mediaForwardInput', { inputRef: 'c' }), f.deps)).toBe(false)
    f.deps.dispatch({ type: 'setPreview', id: 'c' })
    expect(runBinding(bind('mediaForwardPreview'), f.deps)).toBe(false)
    expect(f.seeks.map((s) => s.id)).toEqual(['l', 'a'])
  })
  it('returns false when the source cannot seek (not loaded yet)', () => {
    const f = fake([video('v1')])
    f.deps.seekBy = () => false
    expect(runBinding(bind('mediaForwardInput', { inputRef: 'v1' }), f.deps)).toBe(false)
  })
})

describe('PowerPoint', () => {
  it('targets the Program PPT first, else Preview (as before)', () => {
    const f = fake([ppt('p1'), ppt('p2')], { ppt: { p1: pptState('p1'), p2: pptState('p2') } })
    f.deps.dispatch({ type: 'setPreview', id: 'p2' })
    f.deps.dispatch({ type: 'cut' }) // program p2, preview p1
    runBinding(bind('pptNext'), f.deps)
    expect(f.sent).toEqual([{ id: 'p2', cmd: { cmd: 'next' } }])
  })
  it('falls back to Preview and maps every command', () => {
    const f = fake([color('a'), ppt('p1')], { ppt: { p1: pptState('p1') } })
    f.deps.dispatch({ type: 'setPreview', id: 'p1' })
    for (const a of ['pptNext', 'pptPrev', 'pptFirst', 'pptLast', 'pptBlack'] as const) runBinding(bind(a), f.deps)
    expect(f.sent.map((s) => s.cmd.cmd)).toEqual(['next', 'previous', 'first', 'last', 'black'])
    expect(f.sent.every((s) => s.id === 'p1')).toBe(true)
  })
  it('black toggles back to resume while blanked', () => {
    const f = fake([ppt('p1')], { ppt: { p1: pptState('p1', { state: 'black' }) } })
    f.deps.dispatch({ type: 'setPreview', id: 'p1' })
    runBinding(bind('pptBlack'), f.deps)
    expect(f.sent[0].cmd).toEqual({ cmd: 'resume' })
  })
  it('is not handled (key passes through) when no live show is active', () => {
    const f = fake([ppt('p1')], { ppt: { p1: pptState('p1', { state: 'idle' }) } })
    expect(runBinding(bind('pptNext'), f.deps)).toBe(false)
    expect(f.sent).toEqual([])
  })
})

describe('audio', () => {
  it('master mute toggle / mute / unmute', () => {
    const f = fake([color('a')])
    runBinding(bind('masterMuteToggle'), f.deps)
    expect(f.audio.master.muted).toBe(true)
    runBinding(bind('masterUnmute'), f.deps)
    expect(f.audio.master.muted).toBe(false)
    runBinding(bind('masterMute'), f.deps)
    expect(f.audio.master.muted).toBe(true)
  })
  it('master volume +/- 3 dB by default, or the configured step, clamped', () => {
    const f = fake([color('a')])
    runBinding(bind('masterVolDown'), f.deps)
    expect(f.audio.master.db).toBe(-3)
    runBinding(bind('masterVolDown', { value: 6 }), f.deps)
    expect(f.audio.master.db).toBe(-9)
    runBinding(bind('masterVolUp', { value: 3 }), f.deps)
    runBinding(bind('masterVolUp', { value: 12 }), f.deps)
    runBinding(bind('masterVolUp', { value: 12 }), f.deps)
    expect(f.audio.master.db).toBe(10) // MAX_FADER_DB
  })
  it('input mute toggle / mute / unmute by id', () => {
    const f = fake([color('a'), color('b')])
    const m = (id: string): boolean => f.production.inputs.find((i) => i.id === id)!.audio.muted
    runBinding(bind('inputMuteToggle', { inputRef: 'b' }), f.deps)
    expect(m('b')).toBe(true)
    expect(m('a')).toBe(false)
    runBinding(bind('inputUnmute', { inputRef: 'b' }), f.deps)
    expect(m('b')).toBe(false)
    runBinding(bind('inputMute', { inputRef: 'b' }), f.deps)
    expect(m('b')).toBe(true)
  })
})

describe('outputs, project, UI', () => {
  it('record / stream start, stop and toggle depend on the current status', () => {
    const f = fake([color('a')])
    runBinding(bind('recordStart'), f.deps)
    runBinding(bind('recordToggle'), f.deps)
    runBinding(bind('streamStart'), f.deps)
    expect(f.calls).toEqual(['start:record', 'start:record', 'start:stream'])
    const live = fake([color('a')])
    live.deps.state = () => ({
      production: live.production,
      audio: live.audio,
      outputs: { record: { status: 'live', logTail: [] }, stream: IDLE_OUTPUT }
    })
    runBinding(bind('recordStart'), live.deps)
    runBinding(bind('recordStop'), live.deps)
    runBinding(bind('recordToggle'), live.deps)
    runBinding(bind('streamStop'), live.deps)
    expect(live.calls).toEqual(['stop:record', 'stop:record'])
  })
  it('output window open / close', () => {
    const f = fake([color('a')])
    runBinding(bind('outputOpen'), f.deps)
    runBinding(bind('outputClose'), f.deps)
    expect(f.calls).toEqual(['openWindow', 'closeWindow'])
  })
  it('save / saveAs / open / settings / tabs', () => {
    const f = fake([color('a')])
    f.deps.dispatch({ type: 'createTab', id: 't1', name: 'T1' } as never)
    runBinding(bind('save'), f.deps)
    runBinding(bind('saveAs'), f.deps)
    runBinding(bind('open'), f.deps)
    runBinding(bind('openSettings'), f.deps)
    expect(f.calls).toEqual(['save', 'saveAs', 'open', 'settings'])
  })
  it('tabNext / tabPrev cycle tabs', () => {
    const f = fake([color('a')])
    const seen: ProductionAction[] = []
    const orig = f.deps.dispatch
    f.deps.dispatch = (a) => {
      seen.push(a)
      orig(a)
    }
    runBinding(bind('tabNext'), f.deps)
    runBinding(bind('tabPrev'), f.deps)
    expect(seen).toEqual([
      { type: 'cycleTab', dir: 1 },
      { type: 'cycleTab', dir: -1 }
    ])
  })
})
