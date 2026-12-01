import { describe, expect, it } from 'vitest'
import { fromFileUrl, toFileUrl } from './fileUrl'

describe('file url', () => {
  it('round-trips Windows paths with spaces and Vietnamese characters', () => {
    const p = 'C:\Users\Tâm\Videos\clip #1 (final).mp4'
    expect(fromFileUrl(toFileUrl(p))).toBe(p)
  })
  it('rejects foreign urls', () => {
    expect(fromFileUrl('https://example.com/a')).toBeNull()
  })
})
