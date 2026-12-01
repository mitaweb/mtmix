import { describe, expect, it } from 'vitest'
import { InputGate, sniffInput } from './sniff'

const ascii = (s: string) => Uint8Array.from(Buffer.from(s, 'latin1'))
const cat = (...parts: Uint8Array[]) => Uint8Array.from(Buffer.concat(parts))
const pad = (n: number) => new Uint8Array(n)
const EBML = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3])

describe('sniffInput', () => {
  it('detects H.264 + AAC in an fMP4 init segment', () => {
    const b = cat(pad(4), ascii('ftyp'), pad(40), ascii('moov'), pad(100), ascii('avc1'), pad(80), ascii('avcC'), pad(60), ascii('mp4a'))
    expect(sniffInput(b)).toEqual({ video: 'h264', audio: 'aac' })
  })
  it('detects H.264 + Opus in a WebM/Matroska header', () => {
    const b = cat(EBML, pad(50), ascii('V_MPEG4/ISO/AVC'), pad(30), ascii('A_OPUS'))
    expect(sniffInput(b)).toEqual({ video: 'h264', audio: 'opus' })
  })
  it('detects VP8 and VP9 in WebM', () => {
    expect(sniffInput(cat(EBML, ascii('V_VP8'), pad(9), ascii('A_OPUS')))).toEqual({ video: 'vp8', audio: 'opus' })
    expect(sniffInput(cat(EBML, ascii('V_VP9'), pad(9), ascii('A_OPUS')))).toEqual({ video: 'vp9', audio: 'opus' })
  })
  it('detects AV1 and Opus in mp4', () => {
    expect(sniffInput(cat(pad(4), ascii('ftyp'), pad(8), ascii('moov'), ascii('av01'), pad(4), ascii('Opus')))).toEqual({ video: 'av1', audio: 'opus' })
  })
  it('reports unknown for anything else, including empty input', () => {
    expect(sniffInput(new Uint8Array())).toEqual({ video: 'unknown', audio: 'unknown' })
    expect(sniffInput(pad(500))).toEqual({ video: 'unknown', audio: 'unknown' })
  })
  it('only looks at the beginning of the chunk', () => {
    const b = cat(EBML, ascii('V_VP9'), pad(200_000), ascii('V_MPEG4/ISO/AVC'))
    expect(sniffInput(b).video).toBe('vp9')
  })
})

describe('sniffInput on a bare ftyp box', () => {
  it('ignores codec names that only appear as ftyp brands', () => {
    const ftyp = cat(pad(3), Uint8Array.from([36]), ascii('ftyp'), ascii('isom'), pad(4), ascii('isomiso2avc1mp41'))
    expect(sniffInput(ftyp)).toEqual({ video: 'unknown', audio: 'unknown' })
  })
})

describe('InputGate', () => {
  const run = (chunks: Uint8Array[], opts?: { maxChunks?: number; maxBytes?: number }) => {
    const calls: { info: unknown; bytes: number }[] = []
    const g = new InputGate((info, buffered) => calls.push({ info, bytes: buffered.reduce((n, c) => n + c.byteLength, 0) }), opts)
    for (const c of chunks) g.push(c)
    return { g, calls }
  }
  const moov = cat(pad(4), ascii('moov'), pad(20), ascii('avc1'), pad(20), ascii('mp4a'))

  it('holds back chunks until the codecs are known, then releases everything buffered in order', () => {
    const ftyp = cat(pad(4), ascii('ftyp'), ascii('avc1'))
    const { calls, g } = run([ftyp])
    expect(calls).toHaveLength(0)
    g.push(moov)
    expect(calls).toEqual([{ info: { video: 'h264', audio: 'aac' }, bytes: ftyp.byteLength + moov.byteLength }])
  })
  it('reports later chunks as passthrough', () => {
    const { g, calls } = run([moov])
    expect(calls).toHaveLength(1)
    expect(g.open).toBe(true)
  })
  it('waits through a 1-byte webm first chunk', () => {
    const { calls } = run([Uint8Array.from([0x1a]), cat(EBML, ascii('V_VP9'), ascii('A_OPUS'))])
    expect(calls).toEqual([{ info: { video: 'vp9', audio: 'opus' }, bytes: 1 + 4 + 5 + 6 }])
  })
  it('gives up after maxChunks and reports unknown so ffmpeg can autodetect and transcode', () => {
    const { calls } = run([pad(10), pad(10), pad(10)], { maxChunks: 3 })
    expect(calls).toEqual([{ info: { video: 'unknown', audio: 'unknown' }, bytes: 30 }])
  })
  it('flush() releases what has been buffered when the recording ends early', () => {
    const { g, calls } = run([pad(10)])
    g.flush()
    expect(calls).toEqual([{ info: { video: 'unknown', audio: 'unknown' }, bytes: 10 }])
    g.flush()
    expect(calls).toHaveLength(1)
  })
  it('flush() with nothing buffered does nothing', () => {
    const { g, calls } = run([])
    g.flush()
    expect(calls).toHaveLength(0)
  })
})
