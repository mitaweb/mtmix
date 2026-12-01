import { describe, expect, it } from 'vitest'
import { installGuards } from './updateGuard'

describe('installGuards', () => {
  it('needs nothing when idle and saved', () => {
    expect(installGuards({ dirty: false, record: 'idle', stream: 'idle' })).toEqual({ needsSave: false, activeOutputs: [], warning: null })
  })

  it('asks to save a dirty project', () => {
    expect(installGuards({ dirty: true, record: 'idle', stream: 'idle' }).needsSave).toBe(true)
  })

  it('warns by name for running record and/or stream (including connecting)', () => {
    const g = installGuards({ dirty: false, record: 'live', stream: 'starting' })
    expect(g.activeOutputs).toEqual(['Ghi', 'Stream'])
    expect(g.warning).toBe('Đang ghi/stream (Ghi, Stream) — cập nhật sẽ dừng lại.')
    expect(installGuards({ dirty: false, record: 'idle', stream: 'live' }).warning).toBe('Đang ghi/stream (Stream) — cập nhật sẽ dừng lại.')
  })

  it('does not warn for stopping or error states', () => {
    expect(installGuards({ dirty: false, record: 'stopping', stream: 'error' }).warning).toBeNull()
  })
})
