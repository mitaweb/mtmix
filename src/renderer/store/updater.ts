import { create } from 'zustand'
import type { UpdaterInfo, UpdateState } from '@shared/update'
import { api } from '../bridge'
import { useStore } from './useStore'

interface UpdaterStore {
  info: UpdaterInfo | null
  state: UpdateState
  init: () => () => void
}

/** Trạng thái cập nhật do main đẩy sang; dùng cho tab "Cập nhật" và huy hiệu trên nút Cài đặt. */
export const useUpdater = create<UpdaterStore>((set, get) => ({
  info: null,
  state: { phase: 'idle' },
  init: () => {
    let alive = true
    void api.updater.getInfo().then((info) => alive && set({ info, state: info.state }))
    const off = api.updater.onState((next) => {
      const prev = get().state
      set({ state: next })
      // Kiểm tra yên lặng lúc mở app tìm thấy bản mới: báo nhẹ bằng toast nếu người dùng không đang ở Cài đặt.
      // Lỗi đẩy từ main khi người dùng không ở Cài đặt (vd. lần cập nhật trước phải khôi phục bản cũ).
      if (next.phase === 'error' && !useStore.getState().settingsOpen) useStore.getState().showToast(next.message)
      if (next.phase === 'available' && prev.phase !== 'available' && !useStore.getState().settingsOpen) {
        useStore.getState().showToast(`Có bản MTMix mới ${next.info.version} — mở Cài đặt › Cập nhật.`)
      }
    })
    return () => {
      alive = false
      off()
    }
  }
}))

/** Có bản mới (hoặc đang tải / đã tải xong chờ khởi động lại) → hiện chấm trên nút Cài đặt. */
export function hasPendingUpdate(s: UpdateState): boolean {
  return s.phase === 'available' || s.phase === 'downloading' || s.phase === 'preparing' || s.phase === 'ready'
}
