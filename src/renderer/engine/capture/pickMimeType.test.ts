import { describe, expect, it } from 'vitest'
import { pickMimeType, MIME_PREFERENCES } from './pickMimeType'

describe('pickMimeType', () => {
  it('prefers vp9/opus when everything is supported', () => {
    expect(pickMimeType(() => true)).toBe('video/webm;codecs=vp9,opus')
  })
  it('falls back to vp8 then h264', () => {
    expect(pickMimeType((m) => !m.includes('vp9'))).toBe('video/webm;codecs=vp8,opus')
    expect(pickMimeType((m) => m.includes('h264'))).toBe('video/webm;codecs=h264,opus')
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
    expect(MIME_PREFERENCES[0]).toContain('vp9')
  })
})
