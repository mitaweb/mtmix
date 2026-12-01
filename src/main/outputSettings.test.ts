import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'
import { toOutputSettings } from './outputSettings'

const base = (patch: Partial<AppSettings> = {}): AppSettings => ({ ...DEFAULT_SETTINGS, ...patch })

describe('toOutputSettings', () => {
  it('defaults record folder to <Videos>/MTMix and keeps default pattern', () => {
    const o = toOutputSettings(base(), 'C:\Users\a\Videos')
    expect(o.record.folder).toBe(join('C:\Users\a\Videos', 'MTMix'))
    expect(o.record.fileNamePattern).toBe('MTMix-yyyyMMdd-HHmmss')
    expect(o.ffmpegPath).toBeUndefined()
  })
  it('uses custom folder, pattern and ffmpeg path (trimmed)', () => {
    const o = toOutputSettings(base({ recordDir: ' D:\rec ', recordPattern: 'live-dd', ffmpegPath: ' C:\ff\ffmpeg.exe ' }), 'V')
    expect(o.record).toEqual({ folder: 'D:\rec', fileNamePattern: 'live-dd' })
    expect(o.ffmpegPath).toBe('C:\ff\ffmpeg.exe')
  })
  it('maps stream settings and sanitises bitrates', () => {
    const o = toOutputSettings(
      base({ stream: { url: ' rtmp://x/live ', key: ' k ', bitrateKbps: 6000, audioKbps: 128 } }),
      'V'
    )
    expect(o.stream).toEqual({ url: 'rtmp://x/live', key: 'k', videoKbps: 6000, audioKbps: 128 })
    const bad = toOutputSettings(base({ stream: { url: '', key: '', bitrateKbps: NaN, audioKbps: 0 } }), 'V')
    expect(bad.stream.videoKbps).toBe(4500)
    expect(bad.stream.audioKbps).toBe(160)
  })
})
