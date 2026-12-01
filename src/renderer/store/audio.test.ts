import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AUDIO_STATE,
  audioReducer,
  computeOnAir,
  dbToSlider,
  hasAudioChannel,
  normalizeDb,
  sliderToDb,
  toMixerDb,
  withAudio
} from './audio'
import { createInitialState, makeInput, productionReducer, type ProductionState } from './production'

const withInputs = (): ProductionState => {
  let s = createInitialState()
  for (const id of ['a', 'b', 'c']) s = productionReducer(s, { type: 'addInput', input: makeInput('video', id) })
  return s
}

describe('db normalisation', () => {
  it('keeps values finite and in range', () => {
    expect(normalizeDb(-Infinity)).toBe(-90)
    expect(normalizeDb(NaN)).toBe(-90)
    expect(normalizeDb(30)).toBe(10)
    expect(normalizeDb(-6)).toBe(-6)
  })
  it('maps the floor to -Infinity for the mixer', () => {
    expect(toMixerDb(-90)).toBe(-Infinity)
    expect(toMixerDb(-12)).toBe(-12)
  })
  it('slider round-trips through the fader law (75 = 0 dB)', () => {
    expect(sliderToDb(75)).toBeCloseTo(0, 5)
    expect(dbToSlider(0)).toBe(75)
    expect(sliderToDb(0)).toBe(-90)
    expect(dbToSlider(-90)).toBe(0)
    expect(dbToSlider(sliderToDb(40))).toBe(40)
  })
})

describe('audioReducer', () => {
  it('sets master gain / mute / monitor', () => {
    let s = audioReducer(DEFAULT_AUDIO_STATE, { type: 'setMasterDb', db: -6 })
    s = audioReducer(s, { type: 'setMasterMuted', muted: true })
    s = audioReducer(s, { type: 'setMonitor', on: true })
    expect(s).toEqual({ master: { db: -6, muted: true }, monitor: true })
  })
  it('returns the same reference for no-ops', () => {
    expect(audioReducer(DEFAULT_AUDIO_STATE, { type: 'setMasterDb', db: 0 })).toBe(DEFAULT_AUDIO_STATE)
    expect(audioReducer(DEFAULT_AUDIO_STATE, { type: 'setMonitor', on: false })).toBe(DEFAULT_AUDIO_STATE)
  })
  it('stores -Infinity from the fader as the finite floor', () => {
    expect(audioReducer(DEFAULT_AUDIO_STATE, { type: 'setMasterDb', db: -Infinity }).master.db).toBe(-90)
  })
  it('loadAudio replaces master from project data but keeps monitor', () => {
    const s = audioReducer({ master: { db: -3, muted: true }, monitor: true }, { type: 'loadAudio', audio: { db: -10 } })
    expect(s).toEqual({ master: { db: -10, muted: false }, monitor: true })
    expect(audioReducer(s, { type: 'loadAudio', audio: null }).master).toEqual({ db: 0, muted: false })
  })
})

describe('withAudio', () => {
  it('merges and normalises into one input only', () => {
    const s = withInputs()
    const next = productionReducer(s, {
      type: 'updateInput',
      id: 'a',
      patch: withAudio(s.inputs[0], { gainDb: -Infinity, muted: true })
    })
    expect(next.inputs[0].audio).toEqual({ gainDb: -90, muted: true, followVideo: false })
    expect(next.inputs[1].audio.muted).toBe(false)
  })
})

describe('hasAudioChannel', () => {
  it('video and screen yes; camera only with an audio device; others no', () => {
    expect(hasAudioChannel(makeInput('video', 'v'))).toBe(true)
    expect(hasAudioChannel(makeInput('screen', 's'))).toBe(true)
    expect(hasAudioChannel(makeInput('camera', 'c'))).toBe(false)
    expect(hasAudioChannel(makeInput('camera', 'c', { audioDeviceId: 'mic' }))).toBe(true)
    expect(hasAudioChannel(makeInput('title', 't'))).toBe(false)
  })
  it('audio-only, list, stream yes; colorBars only with tone; visual-only no', () => {
    for (const k of ['list', 'audioFile', 'audioDevice', 'stream'] as const) expect(hasAudioChannel(makeInput(k, 'x'))).toBe(true)
    expect(hasAudioChannel(makeInput('colorBars', 'b'))).toBe(false)
    expect(hasAudioChannel(makeInput('colorBars', 'b', { tone: true }))).toBe(true)
    for (const k of ['photos', 'animatedImage', 'virtual', 'titleTemplate', 'browser', 'powerpoint'] as const) {
      expect(hasAudioChannel(makeInput(k, 'x'))).toBe(false)
    }
  })
})

describe('computeOnAir', () => {
  it('is empty with nothing on program', () => {
    expect(computeOnAir(withInputs())).toEqual([])
  })
  it('follows cut', () => {
    let s = withInputs()
    s = productionReducer(s, { type: 'setPreview', id: 'b' })
    s = productionReducer(s, { type: 'cut' })
    expect(computeOnAir(s)).toEqual(['b'])
  })
  it('includes both ends during a transition and only the target after it ends', () => {
    let s = withInputs()
    s = productionReducer(s, { type: 'setPreview', id: 'b' })
    s = productionReducer(s, { type: 'cut' }) // program b
    s = productionReducer(s, { type: 'setPreview', id: 'a' })
    s = productionReducer(s, { type: 'startTransition', kind: 'fade', now: 0 })
    expect(computeOnAir(s).sort()).toEqual(['a', 'b'])
    s = productionReducer(s, { type: 'completeTransition' })
    expect(computeOnAir(s)).toEqual(['a'])
  })
  it('includes active overlay inputs only', () => {
    let s = withInputs()
    s = productionReducer(s, { type: 'toggleOverlayInput', channel: 0, inputId: 'c' })
    expect(computeOnAir(s)).toEqual(['c'])
    s = productionReducer(s, { type: 'toggleOverlay', channel: 0 })
    expect(computeOnAir(s)).toEqual([])
  })
})
