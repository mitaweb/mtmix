import { describe, expect, it } from 'vitest'
import { isFatalError, maskSecret, parseFfmpegProgress } from './progress'

describe('parseFfmpegProgress', () => {
  it('parses a stats line', () => {
    const l = 'frame=  120 fps= 30 q=28.0 size=     256kB time=00:01:04.50 bitrate= 524.3kbits/s speed=0.98x'
    expect(parseFfmpegProgress(l)).toEqual({ fps: 30, bitrateKbps: 524.3, speed: 0.98, timeSec: 64.5 })
  })
  it('tolerates N/A fields', () => {
    const l = 'frame=    1 fps=0.0 q=0.0 size=       0kB time=N/A bitrate=N/A speed=N/A'
    expect(parseFfmpegProgress(l)).toEqual({ fps: 0 })
  })
  it('returns null for non-stats lines', () => {
    expect(parseFfmpegProgress('Stream mapping:')).toBeNull()
  })
})

describe('isFatalError', () => {
  it.each(['Connection refused', 'rtmp://x: Error opening output files: Input/output error', 'Broken pipe'])(
    'flags %s',
    (l) => expect(isFatalError(l)).toBe(true)
  )
  it('ignores normal lines', () => {
    expect(isFatalError('Stream #0:0: Video: vp9, yuv420p')).toBe(false)
  })
})

describe('maskSecret', () => {
  it('hides every occurrence of the key', () => {
    expect(maskSecret('open rtmp://h/app/KEY123 then KEY123', 'KEY123')).toBe('open rtmp://h/app/*** then ***')
  })
  it('leaves text alone with an empty key', () => {
    expect(maskSecret('abc', '')).toBe('abc')
  })
})
