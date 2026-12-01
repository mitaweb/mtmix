import { useSyncExternalStore } from 'react'
import type { PptLiveState } from '@shared/pptLive'
import { getPptLiveState, subscribePptLive } from '../engine/sources/remote/pptLiveBus'

/** Trạng thái trình chiếu PowerPoint trực tiếp của một input (cập nhật theo thời gian thực từ main). */
export function usePptLive(id: string): PptLiveState | undefined {
  return useSyncExternalStore(
    (cb) => subscribePptLive(id, cb),
    () => getPptLiveState(id)
  )
}
