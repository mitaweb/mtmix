import { describe, expect, it } from 'vitest'
import type { InputConfig } from '@shared/types'
import {
  createInitialState,
  makeInput,
  productionReducer as reduce,
  type ProductionState
} from './production'

const color = (id: string): InputConfig => makeInput('color', id)

function withInputs(...ids: string[]): ProductionState {
  return ids.reduce((s, id) => reduce(s, { type: 'addInput', input: color(id) }), createInitialState())
}

/** a ở Program, b ở Preview. */
function ready(): ProductionState {
  let s = withInputs('a', 'b')
  s = reduce(s, { type: 'cut' })
  return reduce(s, { type: 'setPreview', id: 'b' })
}

describe('inputs', () => {
  it('adds inputs in order and seeds preview with the first one', () => {
    const s = withInputs('a', 'b')
    expect(s.inputs.map((i) => i.id)).toEqual(['a', 'b'])
    expect(s.previewId).toBe('a')
    expect(s.programId).toBeNull()
  })

  it('renames an input and ignores blank names', () => {
    let s = withInputs('a')
    s = reduce(s, { type: 'renameInput', id: 'a', name: 'Camera 1' })
    expect(s.inputs[0].name).toBe('Camera 1')
    s = reduce(s, { type: 'renameInput', id: 'a', name: '   ' })
    expect(s.inputs[0].name).toBe('Camera 1')
  })

  it('reorders inputs', () => {
    let s = withInputs('a', 'b', 'c')
    s = reduce(s, { type: 'reorderInput', id: 'c', toIndex: 0 })
    expect(s.inputs.map((i) => i.id)).toEqual(['c', 'a', 'b'])
    s = reduce(s, { type: 'reorderInput', id: 'c', toIndex: 99 })
    expect(s.inputs.map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })

  it('removing an input clears preview/program/overlay references', () => {
    let s = withInputs('a', 'b')
    s = reduce(s, { type: 'cut' })
    s = reduce(s, { type: 'setPreview', id: 'b' })
    s = reduce(s, { type: 'toggleOverlayInput', channel: 0, inputId: 'b' })
    s = reduce(s, { type: 'removeInput', id: 'b' })
    expect(s.previewId).toBeNull()
    expect(s.overlays[0]).toEqual({ inputId: null, on: false })
    s = reduce(s, { type: 'removeInput', id: 'a' })
    expect(s.programId).toBeNull()
    expect(s.inputs).toHaveLength(0)
  })

  it('removing an input in flight cancels the transition', () => {
    let s = ready()
    s = reduce(s, { type: 'startTransition', kind: 'fade', now: 0 })
    s = reduce(s, { type: 'removeInput', id: 'b' })
    expect(s.transition).toBeNull()
    expect(s.programId).toBe('a')
  })
})

describe('cut', () => {
  it('swaps preview and program', () => {
    let s = ready()
    s = reduce(s, { type: 'cut' })
    expect(s.programId).toBe('b')
    expect(s.previewId).toBe('a')
  })

  it('does nothing without a preview', () => {
    const s = createInitialState()
    expect(reduce(s, { type: 'cut' })).toEqual(s)
  })
})

describe('timed transition', () => {
  it('starts, progresses, then completes and swaps', () => {
    let s = ready()
    s = reduce(s, { type: 'startTransition', kind: 'wipe', now: 1000, durationMs: 800 })
    expect(s.transition).toMatchObject({
      kind: 'wipe',
      fromId: 'a',
      toId: 'b',
      progress: 0,
      mode: 'auto',
      durationMs: 800,
      startedAt: 1000
    })
    s = reduce(s, { type: 'transitionTick', progress: 0.4 })
    expect(s.transition?.progress).toBeCloseTo(0.4)
    expect(s.programId).toBe('a')
    s = reduce(s, { type: 'transitionTick', progress: 1 })
    expect(s.transition).toBeNull()
    expect(s.programId).toBe('b')
    expect(s.previewId).toBe('a')
  })

  it('uses the default duration and remembers the type for the T-bar', () => {
    let s = ready()
    s = reduce(s, { type: 'startTransition', kind: 'slide', now: 0 })
    expect(s.transition?.durationMs).toBe(s.durationMs)
    expect(s.tbarKind).toBe('slide')
  })

  it('cut type is instantaneous and keeps the T-bar kind', () => {
    let s = ready()
    s = reduce(s, { type: 'startTransition', kind: 'cut', now: 0 })
    expect(s.transition).toBeNull()
    expect(s.programId).toBe('b')
    expect(s.tbarKind).toBe('fade')
  })

  it('ignores a second start, preview changes and cut while in flight', () => {
    let s = ready()
    s = reduce(s, { type: 'startTransition', kind: 'fade', now: 0 })
    const before = s
    expect(reduce(s, { type: 'startTransition', kind: 'zoom', now: 5 })).toEqual(before)
    expect(reduce(s, { type: 'setPreview', id: 'a' })).toEqual(before)
    expect(reduce(s, { type: 'cut' })).toEqual(before)
  })

  it('does nothing when preview equals program', () => {
    let s = withInputs('a')
    s = reduce(s, { type: 'cut' })
    expect(reduce(s, { type: 'startTransition', kind: 'fade', now: 0 }).transition).toBeNull()
  })

  it('clamps duration', () => {
    const s = reduce(createInitialState(), { type: 'setDuration', ms: 5 })
    expect(s.durationMs).toBe(50)
    expect(reduce(s, { type: 'setDuration', ms: 99999 }).durationMs).toBe(10000)
  })

  it('quickPlay previews the input and transitions to it', () => {
    let s = withInputs('a', 'b', 'c')
    s = reduce(s, { type: 'cut' })
    s = reduce(s, { type: 'quickPlay', id: 'c', kind: 'fade', now: 0 })
    expect(s.transition).toMatchObject({ fromId: 'a', toId: 'c' })
    s = reduce(s, { type: 'quickPlay', id: 'b', kind: 'cut', now: 0 })
    expect(s.programId).toBe('a') // ignored in flight
  })
})

describe('T-bar', () => {
  it('starts a manual transition using the T-bar kind and follows the handle', () => {
    let s = ready()
    s = reduce(s, { type: 'tbar', position: 0.3, now: 0 })
    expect(s.transition).toMatchObject({ mode: 'manual', kind: 'fade', progress: 0.3 })
    s = reduce(s, { type: 'tbar', position: 0.7, now: 0 })
    expect(s.transition?.progress).toBeCloseTo(0.7)
  })

  it('completes at 1 and swaps like a real switcher', () => {
    let s = ready()
    s = reduce(s, { type: 'tbar', position: 0.5, now: 0 })
    s = reduce(s, { type: 'tbar', position: 1, now: 0 })
    expect(s.transition).toBeNull()
    expect(s.programId).toBe('b')
    expect(s.previewId).toBe('a')
  })

  it('returning to 0 cancels without swapping', () => {
    let s = ready()
    s = reduce(s, { type: 'tbar', position: 0.5, now: 0 })
    s = reduce(s, { type: 'tbar', position: 0, now: 0 })
    expect(s.transition).toBeNull()
    expect(s.programId).toBe('a')
    expect(s.previewId).toBe('b')
  })

  it('ignores position 0 with nothing in flight and ignores T-bar during an auto transition', () => {
    let s = ready()
    expect(reduce(s, { type: 'tbar', position: 0, now: 0 })).toEqual(s)
    s = reduce(s, { type: 'startTransition', kind: 'zoom', now: 0 })
    expect(reduce(s, { type: 'tbar', position: 0.5, now: 0 })).toEqual(s)
  })
})

describe('overlays', () => {
  it('toggleOverlayInput assigns and turns on, then off on second press', () => {
    let s = withInputs('a', 'b')
    s = reduce(s, { type: 'toggleOverlayInput', channel: 1, inputId: 'a' })
    expect(s.overlays[1]).toEqual({ inputId: 'a', on: true })
    s = reduce(s, { type: 'toggleOverlayInput', channel: 1, inputId: 'a' })
    expect(s.overlays[1]).toEqual({ inputId: 'a', on: false })
    s = reduce(s, { type: 'toggleOverlayInput', channel: 1, inputId: 'b' })
    expect(s.overlays[1]).toEqual({ inputId: 'b', on: true })
  })

  it('toggleOverlay needs an assigned input', () => {
    let s = withInputs('a')
    expect(reduce(s, { type: 'toggleOverlay', channel: 2 }).overlays[2].on).toBe(false)
    s = reduce(s, { type: 'assignOverlay', channel: 2, inputId: 'a' })
    s = reduce(s, { type: 'toggleOverlay', channel: 2 })
    expect(s.overlays[2].on).toBe(true)
  })
})

describe('updateInput', () => {
  it('merges a patch without touching id/kind', () => {
    let s = withInputs('a')
    s = reduce(s, { type: 'updateInput', id: 'a', patch: { color: '#ff0000', id: 'zzz', kind: 'image' } as never })
    expect(s.inputs[0]).toMatchObject({ id: 'a', kind: 'color', color: '#ff0000' })
  })

  it('video restart bumps the token and starts playing', () => {
    let s = reduce(createInitialState(), { type: 'addInput', input: makeInput('video', 'v', { path: '/x.mp4' }) })
    s = reduce(s, { type: 'updateInput', id: 'v', patch: { playing: false } })
    s = reduce(s, { type: 'restartVideo', id: 'v' })
    expect(s.inputs[0]).toMatchObject({ restartToken: 1, playing: true })
  })
})

describe('loadProject', () => {
  it('replaces inputs, drops dangling overlay refs and resets switcher state', () => {
    let s = withInputs('a', 'b')
    s = reduce(s, { type: 'cut' })
    s = reduce(s, {
      type: 'loadProject',
      inputs: [color('z')],
      overlays: [
        { inputId: 'z', on: true },
        { inputId: 'gone', on: true },
        { inputId: null, on: false },
        { inputId: null, on: false }
      ],
      durationMs: 900,
      tbarKind: 'wipe'
    })
    expect(s.inputs.map((i) => i.id)).toEqual(['z'])
    expect(s.programId).toBeNull()
    expect(s.previewId).toBe('z')
    expect(s.durationMs).toBe(900)
    expect(s.tbarKind).toBe('wipe')
    expect(s.overlays[0]).toEqual({ inputId: 'z', on: false })
    expect(s.overlays[1]).toEqual({ inputId: null, on: false })
  })
})
