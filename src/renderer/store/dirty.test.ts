import { describe, expect, it } from 'vitest'
import { marksDirty } from './dirty'

describe('marksDirty', () => {
  it('thay đổi cấu hình làm dự án "chưa lưu"', () => {
    expect(marksDirty({ type: 'addInput' } as never)).toBe(true)
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { name: 'Mới' } } as never)).toBe(true)
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { path: 'C:\\x.pptx', slide: 0 } } as never)).toBe(true)
  })

  it('điều khiển lúc chạy (chuyển slide, play/pause, next bài) không làm "chưa lưu"', () => {
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { slide: 3 } } as never)).toBe(false)
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { playing: true } } as never)).toBe(false)
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { cmd: 'next', cmdToken: 4 } } as never)).toBe(false)
    expect(marksDirty({ type: 'updateInput', id: 'a', patch: { index: 2 } } as never)).toBe(false)
  })

  it('chuyển cảnh / preview không làm "chưa lưu"', () => {
    expect(marksDirty({ type: 'cut' } as never)).toBe(false)
    expect(marksDirty({ type: 'setPreview', id: 'a' } as never)).toBe(false)
  })
})
