import { describe, expect, it } from 'vitest'
import { buildRecordArgs, buildRecordFileName, buildStreamArgs } from './args'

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
