import { describe, expect, it } from 'vitest'
import { baseName } from './audioCard'

describe('baseName', () => {
  it('handles Windows and POSIX paths', () => {
    expect(baseName('C:\\Music\\nhạc nền.mp3')).toBe('nhạc nền.mp3')
    expect(baseName('/home/a/b.wav')).toBe('b.wav')
    expect(baseName('x.ogg')).toBe('x.ogg')
  })
})
