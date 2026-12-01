import { describe, expect, it } from 'vitest'
import { buildRecordArgs, buildRecordFileName, buildStreamArgs } from './args'
import type { InputInfo } from '../../shared/output'

const H264_AAC: InputInfo = { video: 'h264', audio: 'aac' }
const H264_OPUS: InputInfo = { video: 'h264', audio: 'opus' }
const VP9_OPUS: InputInfo = { video: 'vp9', audio: 'opus' }
const val = (a: string[], f: string) => a[a.indexOf(f) + 1]

describe('buildRecordArgs by input codec', () => {
  it('remuxes H.264 without re-encoding (no libx264, no cfr filter)', () => {
    const a = buildRecordArgs('o.mp4', H264_AAC)
    expect(val(a, '-c:v')).toBe('copy')
    expect(a).not.toContain('libx264')
    expect(a).not.toContain('-r')
    expect(a).toContain('+faststart')
  })
  it('copies AAC audio but transcodes Opus to AAC', () => {
    expect(val(buildRecordArgs('o.mp4', H264_AAC), '-c:a')).toBe('copy')
    const a = buildRecordArgs('o.mp4', H264_OPUS)
    expect(val(a, '-c:a')).toBe('aac')
    expect(val(a, '-c:v')).toBe('copy')
    expect(a).toContain('aresample=async=1:first_pts=0')
  })
  it('falls back to the x264 transcode for VP8/VP9/unknown input', () => {
    for (const i of [VP9_OPUS, { video: 'vp8', audio: 'opus' } as InputInfo, { video: 'unknown', audio: 'unknown' } as InputInfo]) {
      const a = buildRecordArgs('o.mp4', i)
      expect(val(a, '-c:v')).toBe('libx264')
      expect(val(a, '-fps_mode')).toBe('cfr')
    }
    expect(buildRecordArgs('o.mp4')).toEqual(buildRecordArgs('o.mp4', VP9_OPUS))
  })
})

describe('buildStreamArgs by input codec', () => {
  it('copies H.264 video into FLV and keeps the rtmp url last', () => {
    const a = buildStreamArgs(settings, H264_AAC)
    expect(val(a, '-c:v')).toBe('copy')
    expect(a).not.toContain('libx264')
    expect(val(a, '-f')).toBe('flv')
    expect(a[a.length - 1]).toBe('rtmp://live.example.com/app/abcd-1234')
  })
  it('copies AAC, transcodes Opus to the configured AAC bitrate', () => {
    expect(val(buildStreamArgs(settings, H264_AAC), '-c:a')).toBe('copy')
    const a = buildStreamArgs(settings, H264_OPUS)
    expect(val(a, '-c:a')).toBe('aac')
    expect(val(a, '-b:a')).toBe('160k')
  })
  it('transcodes non-H.264 input with x264 veryfast and a 2 s gop', () => {
    const a = buildStreamArgs(settings, VP9_OPUS)
    expect(val(a, '-c:v')).toBe('libx264')
    expect(val(a, '-preset')).toBe('veryfast')
    expect(val(a, '-g')).toBe('60')
  })
})

const settings = { url: 'rtmp://live.example.com/app/', key: '/abcd-1234/', videoKbps: 4500, audioKbps: 160 }

describe('buildRecordArgs', () => {
  const a = buildRecordArgs('C:\\Videos\\out.mp4')
  it('reads pipe:0 and writes the given path last', () => {
    expect(a[a.indexOf('-i') + 1]).toBe('pipe:0')
    expect(a[a.length - 1]).toBe('C:\\Videos\\out.mp4')
  })
  it('encodes H.264 + AAC with faststart and constant frame rate', () => {
    expect(a).toEqual(expect.arrayContaining(['libx264', 'veryfast', 'aac', '+faststart', 'cfr']))
  })
})

describe('buildStreamArgs', () => {
  const a = buildStreamArgs(settings)
  const val = (f: string) => a[a.indexOf(f) + 1]
  it('joins url and key with a single slash', () => {
    expect(a[a.length - 1]).toBe('rtmp://live.example.com/app/abcd-1234')
    expect(val('-f')).toBe('flv')
  })
  it('sets rate control and gop for 30fps', () => {
    expect(val('-b:v')).toBe('4500k')
    expect(val('-maxrate')).toBe('4500k')
    expect(val('-bufsize')).toBe('9000k')
    expect(val('-g')).toBe('60')
    expect(val('-tune')).toBe('zerolatency')
    expect(val('-pix_fmt')).toBe('yuv420p')
  })
  it('uses aac at configured bitrate and 48k', () => {
    expect(val('-b:a')).toBe('160k')
    expect(val('-ar')).toBe('48000')
  })
})

describe('buildRecordFileName', () => {
  const d = new Date(2026, 11, 1, 9, 5, 7)
  it('expands date tokens and adds .mp4', () => {
    expect(buildRecordFileName('MTMix-yyyyMMdd-HHmmss', d)).toBe('MTMix-20261201-090507.mp4')
  })
  it('strips illegal characters and a duplicate extension', () => {
    expect(buildRecordFileName('a:b/c.mp4', d)).toBe('a_b_c.mp4')
  })
  it('falls back to a default pattern when empty', () => {
    expect(buildRecordFileName('  ', d)).toBe('MTMix-20261201-090507.mp4')
  })
})
