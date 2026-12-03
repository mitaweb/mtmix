import { create } from 'zustand'
import { applyStallEvent, type StallEpisode } from '@shared/perf'
import { api } from '../bridge'

interface PerfStallStore {
  list: StallEpisode[]
  /** Đăng ký nhận sự kiện giật từ main; trả về hàm huỷ. */
  init: () => () => void
}

/** Các lần giật gần đây (main phát hiện); thanh trạng thái hiện huy hiệu cho trong 1 phút gần nhất. */
export const usePerfStalls = create<PerfStallStore>((set) => ({
  list: [],
  init: () => api.perf.onStall((e) => set((s) => ({ list: applyStallEvent(s.list, e) })))
}))
