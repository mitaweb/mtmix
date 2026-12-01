import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ screen: {}, shell: {} }))

import { buildOutputWindowOptions, describeDisplays, parseDisplayId, pickDisplay } from './outputWindow'

describe('outputWindow pure helpers', () => {
  it('describeDisplays labels and flags primary', () => {
    const r = describeDisplays(
      [
        { id: 1, label: '', bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
        { id: 2, label: 'Projector', bounds: { x: 1920, y: 0, width: 1280, height: 720 } }
      ],
      1
    )
    expect(r[0]).toMatchObject({ id: 1, primary: true, label: 'Màn hình 1 - 1920x1080 (chính)' })
    expect(r[1]).toMatchObject({ id: 2, primary: false, label: 'Projector - 1280x720' })
  })
  it('parseDisplayId', () => {
    expect(parseDisplayId('popup=yes,display=42,left=0')).toBe(42)
    expect(parseDisplayId('display=7')).toBe(7)
    expect(parseDisplayId('left=0,xdisplay=7')).toBeNull()
    expect(parseDisplayId('')).toBeNull()
  })
  it('pickDisplay falls back to primary then first', () => {
    const ds = [{ id: 1 }, { id: 2 }]
    expect(pickDisplay(ds, 2, 1)?.id).toBe(2)
    expect(pickDisplay(ds, 99, 1)?.id).toBe(1)
    expect(pickDisplay(ds, null, 5)?.id).toBe(1)
    expect(pickDisplay([], null, 1)).toBeUndefined()
  })
  it('buildOutputWindowOptions is frameless fullscreen black and isolated', () => {
    const o = buildOutputWindowOptions({ x: 10, y: 20, width: 800, height: 600 })
    expect(o).toMatchObject({ x: 10, y: 20, width: 800, height: 600, frame: false, fullscreen: true, backgroundColor: '#000000' })
    expect(o.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false })
  })
})
