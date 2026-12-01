// Hàm thuần cho nút Ghi / Stream: định dạng đồng hồ, trạng thái -> màu/nhãn.

import type { OutputState, OutputStatus } from '@shared/output'

export type OutputKind = 'record' | 'stream'
export type OutputTone = 'idle' | 'connecting' | 'live' | 'stopping' | 'error'

export const IDLE_OUTPUT: OutputState = { status: 'idle', logTail: [] }

/** 65000 -> "01:05"; từ 1 giờ -> "1:01:05". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function outputTone(status: OutputStatus): OutputTone {
  switch (status) {
    case 'starting':
      return 'connecting'
    case 'live':
      return 'live'
    case 'stopping':
      return 'stopping'
    case 'error':
      return 'error'
    default:
      return 'idle'
  }
}

/** Đang chạy (kể cả đang kết nối) nghĩa là nút sẽ thành "Dừng". */
export function isOutputActive(status: OutputStatus): boolean {
  return status === 'starting' || status === 'live'
}

const LABELS: Record<OutputKind, Record<OutputTone, string>> = {
  record: { idle: 'Ghi', connecting: 'Đang khởi động', live: 'REC', stopping: 'Đang dừng', error: 'Lỗi ghi' },
  stream: { idle: 'Stream', connecting: 'Đang kết nối', live: 'LIVE', stopping: 'Đang dừng', error: 'Lỗi stream' }
}

export function outputLabel(kind: OutputKind, status: OutputStatus): string {
  return LABELS[kind][outputTone(status)]
}

/** "1234 kbps" / "2.5 Mbps" ngắn gọn cho thanh trạng thái. */
export function formatBitrate(kbps: number | undefined): string {
  if (kbps === undefined || !Number.isFinite(kbps)) return '—'
  return kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${Math.round(kbps)} kbps`
}
