// Điều kiện cần xử lý trước khi khởi động lại để cập nhật: dự án chưa lưu, Ghi / Stream đang chạy.

import type { OutputStatus } from '@shared/output'
import { isOutputActive } from './outputs'

export interface InstallGuards {
  needsSave: boolean
  activeOutputs: Array<'Ghi' | 'Stream'>
  warning: string | null
}

export function installGuards(s: { dirty: boolean; record: OutputStatus; stream: OutputStatus }): InstallGuards {
  const activeOutputs: InstallGuards['activeOutputs'] = []
  if (isOutputActive(s.record)) activeOutputs.push('Ghi')
  if (isOutputActive(s.stream)) activeOutputs.push('Stream')
  return {
    needsSave: s.dirty,
    activeOutputs,
    warning: activeOutputs.length ? `Đang ghi/stream (${activeOutputs.join(', ')}) — cập nhật sẽ dừng lại.` : null
  }
}
