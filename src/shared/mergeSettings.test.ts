import { describe, expect, it } from 'vitest'
import { mergeSettings } from './mergeSettings'
import { DEFAULT_BINDINGS } from './shortcuts'
import { DEFAULT_SETTINGS } from './types'

describe('mergeSettings (migration)', () => {
  it('settings file without shortcuts => default shortcuts', () => {
    const old = { ffmpegPath: 'C:/ff.exe', recordDir: '', recordPattern: 'x', stream: { url: 'rtmp://a', key: 'k', bitrateKbps: 1, audioKbps: 2 } }
    const s = mergeSettings(DEFAULT_SETTINGS, old as never)
    expect(s.ffmpegPath).toBe('C:/ff.exe')
    expect(s.shortcuts).toEqual(DEFAULT_BINDINGS)
  })
  it('keeps a saved custom list, including an empty one', () => {
    const custom = [{ id: 'a', keys: 'Ctrl+1', action: 'fadeInput', inputRef: 'in1' }]
    expect(mergeSettings(DEFAULT_SETTINGS, { shortcuts: custom } as never).shortcuts).toEqual(custom)
    expect(mergeSettings(DEFAULT_SETTINGS, { shortcuts: [] }).shortcuts).toEqual([])
  })
  it('falls back to the base when the stored value is corrupt', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, { shortcuts: 'oops' } as never).shortcuts).toEqual(DEFAULT_BINDINGS)
  })
  it('a patch without shortcuts does not reset them', () => {
    const base = mergeSettings(DEFAULT_SETTINGS, { shortcuts: [] })
    expect(mergeSettings(base, { ffmpegPath: 'x' }).shortcuts).toEqual([])
  })
})

describe('mergeSettings autoOutputSecondary', () => {
  it('file cũ chưa có khoá => mặc định bật', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, { ffmpegPath: 'x' }).autoOutputSecondary).toBe(true)
  })
  it('giữ giá trị boolean đã lưu; giá trị hỏng => giữ bản gốc', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, { autoOutputSecondary: false }).autoOutputSecondary).toBe(false)
    const off = mergeSettings(DEFAULT_SETTINGS, { autoOutputSecondary: false })
    expect(mergeSettings(off, { autoOutputSecondary: 'yes' } as never).autoOutputSecondary).toBe(false)
  })
})

describe('mergeSettings perfLog', () => {
  it('defaults to on and accepts only booleans', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, { ffmpegPath: 'x' }).perfLog).toBe(true)
    const off = mergeSettings(DEFAULT_SETTINGS, { perfLog: false })
    expect(off.perfLog).toBe(false)
    expect(mergeSettings(off, { perfLog: 'no' } as never).perfLog).toBe(false)
  })
})
