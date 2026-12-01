import type { ProductionAction } from './production'

/** Các action làm thay đổi nội dung dự án (đánh dấu chưa lưu). */
const CONFIG_ACTIONS = new Set<ProductionAction['type']>([
  'addInput',
  'removeInput',
  'renameInput',
  'reorderInput',
  'updateInput',
  'assignOverlay',
  'toggleOverlayInput',
  'setDuration',
  'createTab',
  'renameTab',
  'deleteTab',
  'moveTab',
  'assignInputToTab',
  'unassignInputFromTab'
])

/**
 * Trường chỉ là trạng thái lúc chạy: chuyển slide, play/pause, chuyển bài, lệnh điều hướng.
 * Đổi riêng các trường này không phải là sửa dự án nên không hỏi lưu khi thoát.
 */
const RUNTIME_KEYS = new Set(['slide', 'playing', 'index', 'cmd', 'cmdToken', 'cmdIndex', 'running', 'clockRunning'])

export function marksDirty(a: ProductionAction): boolean {
  if (!CONFIG_ACTIONS.has(a.type)) return false
  if (a.type === 'updateInput') {
    const keys = Object.keys((a as { patch?: Record<string, unknown> }).patch ?? {})
    if (keys.length > 0 && keys.every((k) => RUNTIME_KEYS.has(k))) return false
  }
  return true
}
