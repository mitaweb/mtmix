import { describe, expect, it } from 'vitest'
import { REMOTE_ADD_ORDER } from './editors/remote/remoteKinds'
import { ADD_SECTIONS, metaFor } from './addMenu'

const items = ADD_SECTIONS.flatMap((s) => s.items)

describe('menu Thêm input', () => {
  it('có đúng 5 nhóm theo thứ tự', () => {
    expect(ADD_SECTIONS.map((s) => s.title)).toEqual(['Video & ảnh', 'Âm thanh', 'Trực tiếp', 'Tiêu đề', 'Khác'])
  })
  it('khoá mục là duy nhất và mỗi mục có nhãn + icon', () => {
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length)
    for (const i of items) {
      expect(i.label.length).toBeGreaterThan(0)
      expect(i.Icon).toBeTruthy()
    }
  })
  it('đủ mọi loại input một lần, 4 mẫu tiêu đề đều có', () => {
    const kinds = new Set(items.map((i) => i.kind))
    for (const k of ['camera', 'screen', 'video', 'image', 'color', 'title', 'list', 'audioFile', 'audioDevice', 'photos', 'colorBars', 'animatedImage', 'virtual', 'titleTemplate', ...REMOTE_ADD_ORDER]) {
      expect(kinds.has(k as never)).toBe(true)
    }
    expect(items.filter((i) => i.kind === 'titleTemplate').map((i) => i.template)).toEqual(['ticker', 'clock', 'countdown', 'scoreboard'])
    expect(items.filter((i) => i.kind !== 'titleTemplate').length).toBe(new Set(items.filter((i) => i.kind !== 'titleTemplate').map((i) => i.kind)).size)
  })
  it('metaFor tra nhãn theo mẫu tiêu đề', () => {
    expect(metaFor({ kind: 'titleTemplate', template: 'clock' }).label).toBe('Đồng hồ')
    expect(metaFor({ kind: 'stream' }).label).toBe('Luồng mạng')
  })
})
