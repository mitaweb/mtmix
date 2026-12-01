import { describe, expect, it } from 'vitest'
import type { InputConfig } from '@shared/types'
import { applyPlayback, formatRemaining, playbackCommands, type PlaybackCommand } from './playback'
import { createInitialState, makeInput, productionReducer as reduce, type ProductionAction, type ProductionState } from './production'
import { parseProject, serializeProject } from './project'

const vid = (id: string, extra: Record<string, unknown> = {}): InputConfig => makeInput('video', id, { path: `C:\\${id}.mp4`, ...extra })
const col = (id: string): InputConfig => makeInput('color', id)
type Vid = Extract<InputConfig, { kind: 'video' }>
const playingOf = (i: InputConfig): boolean => (i as Vid).playing

function build(...inputs: InputConfig[]): ProductionState {
  return inputs.reduce((s, input) => reduce(s, { type: 'addInput', input }), createInitialState())
}

/** Chạy một chuỗi action, gom lệnh phát/dừng của từng bước (đúng như router quan sát store). */
function run(start: ProductionState, ...actions: ProductionAction[]): { state: ProductionState; steps: PlaybackCommand[][] } {
  let s = start
  const steps: PlaybackCommand[][] = []
  for (const a of actions) {
    const next = reduce(s, a)
    const cmds = playbackCommands(s, next)
    steps.push(cmds)
    s = reduce(next, { type: 'applyPlayback', commands: cmds })
  }
  return { state: s, steps }
}

describe('defaults', () => {
  it('a new video input is paused with vMix-like options', () => {
    const v = vid('v') as Vid
    expect(v.playing).toBe(false)
    expect([v.autoPlay, v.autoPause, v.autoRestart]).toEqual([true, true, false])
  })
  it('a new list input is paused with the same options', () => {
    const l = makeInput('list', 'l') as Extract<InputConfig, { kind: 'list' }>
    expect(l.playing).toBe(false)
    expect([l.autoPlay, l.autoPause, l.autoRestart]).toEqual([true, true, false])
  })
})

describe('adding', () => {
  it('does not start playing and emits no commands', () => {
    const before = createInitialState()
    const after = reduce(before, { type: 'addInput', input: vid('v') })
    expect(playbackCommands(before, after)).toEqual([])
    expect(playingOf(after.inputs[0])).toBe(false)
  })
})

describe('program changes', () => {
  it('cut plays the incoming video and pauses the outgoing one', () => {
    const s = reduce(build(vid('a'), vid('b')), { type: 'cut' }) // a lên Program
    const r = run(s, { type: 'setPreview', id: 'b' }, { type: 'cut' })
    expect(r.steps[0]).toEqual([])
    expect(r.steps[1]).toEqual([
      { id: 'b', action: 'play' },
      { id: 'a', action: 'pause' }
    ])
  })

  it('fade starts playing at transition start, pauses outgoing only when it completes', () => {
    const s = reduce(build(vid('a'), vid('b')), { type: 'cut' })
    const r = run(s, { type: 'quickPlay', id: 'b', kind: 'fade', now: 0 }, { type: 'transitionTick', progress: 0.5 }, { type: 'completeTransition' })
    expect(r.steps[0]).toEqual([{ id: 'b', action: 'play' }])
    expect(r.steps[1]).toEqual([])
    expect(r.steps[2]).toEqual([{ id: 'a', action: 'pause' }])
    expect(r.state.inputs.map(playingOf)).toEqual([false, true])
  })

  it('T-bar drag plays the target; cancelling back to 0 pauses it again', () => {
    let s = reduce(build(vid('a'), vid('b')), { type: 'cut' })
    s = reduce(s, { type: 'setPreview', id: 'b' })
    const r = run(s, { type: 'tbar', position: 0.3, now: 0 }, { type: 'tbar', position: 0.6, now: 1 }, { type: 'tbar', position: 0, now: 2 })
    expect(r.steps[0]).toEqual([{ id: 'b', action: 'play' }])
    expect(r.steps[1]).toEqual([])
    expect(r.steps[2]).toEqual([{ id: 'b', action: 'pause' }])
  })

  it('Preview alone never auto-plays', () => {
    const s = reduce(build(vid('a'), vid('b')), { type: 'cut' })
    const r = run(s, { type: 'setPreview', id: 'b' })
    expect(r.steps[0]).toEqual([])
  })

  it('manual play in Preview (pre-roll) is respected, then Program takes over', () => {
    let s = reduce(build(vid('a'), vid('b')), { type: 'cut' })
    s = reduce(s, { type: 'setPreview', id: 'b' })
    s = reduce(s, { type: 'updateInput', id: 'b', patch: { playing: true } })
    expect(playingOf(s.inputs[1])).toBe(true)
    const r = run(s, { type: 'cut' })
    expect(r.steps[0]).toEqual([
      { id: 'b', action: 'play' },
      { id: 'a', action: 'pause' }
    ])
  })
})

describe('options', () => {
  it('autoRestart restarts instead of resuming', () => {
    const s = reduce(build(vid('a'), vid('b', { autoRestart: true })), { type: 'cut' })
    const r = run(s, { type: 'quickPlay', id: 'b', kind: 'cut', now: 0 })
    expect(r.steps[0]).toContainEqual({ id: 'b', action: 'restart' })
    const b = r.state.inputs[1] as Vid
    expect(b.playing).toBe(true)
    expect(b.restartToken).toBe(1)
  })

  it('autoPlay off: incoming video is left alone', () => {
    const s = reduce(build(vid('a'), vid('b', { autoPlay: false })), { type: 'cut' })
    const r = run(s, { type: 'quickPlay', id: 'b', kind: 'cut', now: 0 })
    expect(r.steps[0]).toEqual([{ id: 'a', action: 'pause' }])
  })

  it('autoPause off: outgoing video keeps playing', () => {
    const s = reduce(build(vid('a', { autoPause: false }), vid('b')), { type: 'cut' })
    const r = run(s, { type: 'quickPlay', id: 'b', kind: 'cut', now: 0 })
    expect(r.steps[0]).toEqual([{ id: 'b', action: 'play' }])
  })

  it('non video/list inputs never get commands', () => {
    const s = reduce(build(col('a'), col('b')), { type: 'cut' })
    expect(run(s, { type: 'quickPlay', id: 'b', kind: 'fade', now: 0 }).steps[0]).toEqual([])
  })

  it('list inputs follow the same rules', () => {
    const s = reduce(build(col('a'), makeInput('list', 'l', { paths: ['x.mp4'] })), { type: 'cut' })
    const r = run(s, { type: 'quickPlay', id: 'l', kind: 'fade', now: 0 }, { type: 'completeTransition' })
    expect(r.steps[0]).toEqual([{ id: 'l', action: 'play' }])
    expect(playingOf(r.state.inputs[1])).toBe(true)
  })
})

describe('overlays', () => {
  it('overlay on plays, off pauses', () => {
    const s = reduce(build(col('a'), vid('v')), { type: 'cut' })
    const r = run(s, { type: 'toggleOverlayInput', channel: 0, inputId: 'v' }, { type: 'toggleOverlay', channel: 0 })
    expect(r.steps[0]).toEqual([{ id: 'v', action: 'play' }])
    expect(r.steps[1]).toEqual([{ id: 'v', action: 'pause' }])
  })

  it('an input leaving Program keeps playing while its overlay is on', () => {
    let s = build(vid('v'), col('b'))
    s = reduce(s, { type: 'cut' }) // v lên Program
    s = reduce(s, { type: 'toggleOverlayInput', channel: 0, inputId: 'v' })
    const r = run(s, { type: 'quickPlay', id: 'b', kind: 'cut', now: 0 })
    expect(r.steps[0]).toEqual([])
  })
})

describe('applyPlayback', () => {
  it('ignores unknown ids and keeps untouched inputs by reference', () => {
    const s = build(vid('a'), vid('b'))
    const out = applyPlayback(s.inputs, [
      { id: 'zzz', action: 'play' },
      { id: 'a', action: 'play' }
    ])
    expect(out[1]).toBe(s.inputs[1])
    expect(playingOf(out[0])).toBe(true)
  })
})

describe('project load', () => {
  it('old projects get the defaults; playing is always off after loading', () => {
    const old = JSON.stringify({ app: 'MTMix', version: 1, inputs: [{ id: 'v', kind: 'video', path: 'a.mp4', loop: true, playing: true, restartToken: 4 }] })
    const r = parseProject(old)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const v = r.project.inputs[0] as Vid
    expect([v.playing, v.autoPlay, v.autoPause, v.autoRestart]).toEqual([false, true, true, false])
  })

  it('round-trips custom options', () => {
    const s = build(vid('v', { autoPlay: false, autoPause: false, autoRestart: true }))
    const r = parseProject(serializeProject(s, { stream: { url: '', bitrateKbps: 1 } }))
    if (!r.ok) throw new Error('parse')
    const v = r.project.inputs[0] as Vid
    expect([v.autoPlay, v.autoPause, v.autoRestart]).toEqual([false, false, true])
  })
})

describe('formatRemaining', () => {
  it('formats mm:ss rounding up', () => {
    expect(formatRemaining(0)).toBe('00:00')
    expect(formatRemaining(0.3)).toBe('00:01')
    expect(formatRemaining(65)).toBe('01:05')
    expect(formatRemaining(3599.2)).toBe('60:00')
  })
})
