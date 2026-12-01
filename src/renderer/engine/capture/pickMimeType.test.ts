import { describe, expect, it } from 'vitest'
import { pickMimeType, MIME_PREFERENCES, isH264Mime, bitrateFor, keyFrameIntervalMs } from './pickMimeType'

describe('pickMimeType', () => {
  it('prefers hardware-friendly H.264 + AAC in mp4 when everything is supported', () => {
    expect(pickMimeType(() => true)).toBe('video/mp4;codecs=avc1.640028,mp4a.40.2')
  })
  it('falls back to H.264 in webm, then vp9, then vp8', () => {
    expect(pickMimeType((m) => !m.startsWith('video/mp4'))).toBe('video/webm;codecs=h264,opus')
    expect(pickMimeType((m) => !isH264Mime(m))).toBe('video/webm;codecs=vp9,opus')
    expect(pickMimeType((m) => m.includes('vp8'))).toBe('video/webm;codecs=vp8,opus')
  })
  it('falls back to plain webm', () => {
    expect(pickMimeType((m) => m === 'video/webm')).toBe('video/webm')
  })
  it('returns null when nothing is supported or the probe throws', () => {
    expect(pickMimeType(() => false)).toBeNull()
    expect(
      pickMimeType(() => {
        throw new Error('x')
      })
    ).toBeNull()
  })
  it('honours custom preferences', () => {
    expect(pickMimeType(() => true, ['a', 'b'])).toBe('a')
    expect(MIME_PREFERENCES[0]).toContain('avc1')
  })
})

describe('isH264Mime', () => {
  it('recognises avc1/h264 codecs only', () => {
    expect(isH264Mime('video/mp4;codecs=avc1.640028,mp4a.40.2')).toBe(true)
    expect(isH264Mime('video/webm;codecs=h264,opus')).toBe(true)
    expect(isH264Mime('video/webm;codecs=vp9,opus')).toBe(false)
    expect(isH264Mime('video/webm')).toBe(false)
  })
})

describe('bitrateFor', () => {
  it('uses the target bitrate as-is for H.264 (it is the final bitrate)', () => {
    expect(bitrateFor('video/mp4;codecs=avc1.640028,mp4a.40.2', 4_500_000)).toBe(4_500_000)
  })
  it('adds headroom for the intermediate vp8/vp9 stream that ffmpeg re-encodes', () => {
    expect(bitrateFor('video/webm;codecs=vp8,opus', 4_000_000)).toBe(6_000_000)
  })
})

describe('keyFrameIntervalMs', () => {
  it('uses 1.5 s for live streams (sparse frames overshoot, target a GOP <= 2 s) and 2 s for recordings', () => {
    expect(keyFrameIntervalMs('stream')).toBe(1500)
    expect(keyFrameIntervalMs('record')).toBe(2000)
  })
})
