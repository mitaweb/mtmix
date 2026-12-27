import { describe, expect, it, vi } from 'vitest'
import type { DisplayInfo } from '@shared/types'

vi.mock('../../bridge', () => ({ api: {} }))
vi.mock('../engine', () => ({ programCanvas: {}, isProgramStill: () => false, onProgramFrame: () => () => {} }))
vi.mock('./ProgramOutputWindow', () => ({ ProgramOutputWindow: class {} }))

const d = (id: number, primary: boolean): DisplayInfo => ({ id, label: String(id), primary, bounds: { x: 0, y: 0, width: 1, height: 1 } })

describe('pickOutputDisplay', async () => {
  const { pickOutputDisplay } = await import('./programWindow')
  it('prefers the last used display, then a secondary one, then the primary', () => {
    const list = [d(1, true), d(2, false), d(3, false)]
    expect(pickOutputDisplay(list, 3)?.id).toBe(3)
    expect(pickOutputDisplay(list, null)?.id).toBe(2)
    expect(pickOutputDisplay(list, 99)?.id).toBe(2)
    expect(pickOutputDisplay([d(1, true)], null)?.id).toBe(1)
    expect(pickOutputDisplay([], null)).toBeUndefined()
  })
})

describe('outputButtonAction', async () => {
  const { outputButtonAction } = await import('./programWindow')
  it('có màn hình phụ: bấm Output là chiếu thẳng ra màn hình phụ', () => {
    expect(outputButtonAction(false, [d(1, true), d(2, false)])).toEqual({ kind: 'open', displayId: 2 })
  })
  it('chỉ có một màn hình: mở menu kèm gợi ý Win+P → Mở rộng', () => {
    expect(outputButtonAction(false, [d(1, true)])).toEqual({ kind: 'menu', singleDisplay: true })
  })
  it('output đang mở: bấm là mở menu (đổi màn hình / đóng)', () => {
    expect(outputButtonAction(true, [d(1, true), d(2, false)])).toEqual({ kind: 'menu', singleDisplay: false })
  })
})
