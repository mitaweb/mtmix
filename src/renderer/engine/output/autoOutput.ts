import type { DisplayInfo } from '@shared/types'

/** Quyết định tự động xuất Program ra màn hình phụ (thuần, không phụ thuộc Electron / DOM). */
export interface AutoOutputInput {
  /** Cài đặt "Tự xuất Output ra màn hình 2 khi được cắm". */
  enabled: boolean
  /** Danh sách màn hình ở lần xét trước; null = lần đầu (khởi động app). */
  prev: readonly DisplayInfo[] | null
  next: readonly DisplayInfo[]
  isOpen: boolean
  /** Màn hình đang chiếu output (null nếu đóng). */
  openDisplayId: number | null
  /** Người dùng đã tự đóng output khi màn phụ vẫn đang cắm: không tự mở lại cho tới khi rút / cắm lại. */
  userClosed: boolean
}

export type AutoOutputAction =
  | { kind: 'open'; displayId: number }
  | { kind: 'close' }
  | { kind: 'move'; displayId: number }
  | { kind: 'none' }

export interface AutoOutputDecision {
  action: AutoOutputAction
  /** Giá trị mới của cờ userClosed. */
  userClosed: boolean
}

const sameBounds = (a: DisplayInfo, b: DisplayInfo): boolean =>
  a.bounds.x === b.bounds.x && a.bounds.y === b.bounds.y && a.bounds.width === b.bounds.width && a.bounds.height === b.bounds.height

export function decideAutoOutput(i: AutoOutputInput): AutoOutputDecision {
  const none: AutoOutputAction = { kind: 'none' }
  if (!i.enabled) return { action: none, userClosed: i.userClosed }
  const secondary = i.next.filter((d) => !d.primary)
  const added = secondary.filter((d) => !i.prev?.some((p) => p.id === d.id))

  if (i.isOpen) {
    const cur = i.next.find((d) => d.id === i.openDisplayId)
    if (!cur) {
      // Màn đang chiếu biến mất: không để cửa sổ fullscreen rơi vào màn chính che giao diện.
      const to = secondary[0]
      return { action: to ? { kind: 'move', displayId: to.id } : { kind: 'close' }, userClosed: false }
    }
    const before = i.prev?.find((p) => p.id === cur.id)
    if (before && !sameBounds(before, cur)) return { action: { kind: 'move', displayId: cur.id }, userClosed: false }
    return { action: none, userClosed: false }
  }

  if (secondary.length === 0) return { action: none, userClosed: false }
  if (i.userClosed && added.length === 0) return { action: none, userClosed: true }
  const target = added[0] ?? secondary[0]
  return { action: { kind: 'open', displayId: target.id }, userClosed: false }
}

/** Thông báo ngắn trên thanh trạng thái; null nếu không cần. */
export function autoOutputMessage(action: AutoOutputAction, display: DisplayInfo | undefined): string | null {
  const size = display ? ` (${display.bounds.width}×${display.bounds.height})` : ''
  if (action.kind === 'open') return `Đã xuất Output ra màn hình 2${size}`
  if (action.kind === 'move') return `Đã cập nhật Output theo màn hình 2${size}`
  if (action.kind === 'close') return 'Màn hình 2 đã ngắt: đã đóng Output'
  return null
}
