import { describe, expect, it } from 'vitest'
import { parseByteRange } from './byteRange'

describe('parseByteRange', () => {
  it('start-end', () => {
    expect(parseByteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99, contentRange: 'bytes 0-99/1000', length: 100 })
  })
  it('open-ended runs to the last byte', () => {
    expect(parseByteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999, contentRange: 'bytes 900-999/1000', length: 100 })
  })
  it('suffix range is the last N bytes', () => {
    expect(parseByteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999, contentRange: 'bytes 900-999/1000', length: 100 })
  })
  it('clamps end past the file size', () => {
    expect(parseByteRange('bytes=990-5000', 1000)).toMatchObject({ start: 990, end: 999, length: 10 })
  })
  it('null header, garbage, multi-range or unsatisfiable -> null / "unsatisfiable"', () => {
    expect(parseByteRange(null, 1000)).toBeNull()
    expect(parseByteRange('items=0-1', 1000)).toBeNull()
    expect(parseByteRange('bytes=0-1,5-6', 1000)).toBeNull()
    expect(parseByteRange('bytes=2000-3000', 1000)).toBe('unsatisfiable')
    expect(parseByteRange('bytes=5-2', 1000)).toBeNull()
  })
  it('empty file has no satisfiable range', () => {
    expect(parseByteRange('bytes=0-', 0)).toBe('unsatisfiable')
  })
})
