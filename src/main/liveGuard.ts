// Khi đang Ghi / Stream: chặn Windows tạm dừng ứng dụng / tắt màn hình và nâng ưu tiên tiến trình
// lên "Above normal" để nhịp vẽ / mã hoá ít bị tiến trình nền khác giành CPU. Hết live thì trả đúng mức cũ
// của từng tiến trình (GPU process của Chromium vốn đã cao hơn bình thường, không hạ nó xuống Normal).

export interface LiveGuardDeps {
  startBlocker: () => number
  stopBlocker: (id: number) => void
  /** PID của app (main, renderer, GPU, utility) tại thời điểm gọi. */
  getPids: () => number[]
  getPriority: (pid: number) => number
  setPriority: (pid: number, priority: number) => void
  readonly above: number
}

export interface LiveGuard {
  set(active: boolean): void
  readonly active: boolean
}

export function createLiveGuard(deps: LiveGuardDeps): LiveGuard {
  let blocker: number | null = null
  /** pid -> mức ưu tiên ban đầu, để trả lại khi hết live. */
  const raised = new Map<number, number>()

  const raise = (pids: number[]): void => {
    for (const pid of pids) {
      if (raised.has(pid)) continue
      try {
        const before = deps.getPriority(pid)
        // Chỉ nâng khi mức hiện tại thấp hơn "above" (số lớn hơn = ưu tiên thấp hơn trong os.constants.priority).
        if (before > deps.above) {
          deps.setPriority(pid, deps.above)
          raised.set(pid, before)
        }
      } catch {
        // tiến trình đã thoát hoặc không đủ quyền: bỏ qua
      }
    }
  }

  return {
    get active() {
      return blocker !== null
    },
    set(active) {
      if (active) {
        if (blocker === null) blocker = deps.startBlocker()
        raise(deps.getPids()) // gọi lại khi live: nâng nốt tiến trình mới sinh (cửa sổ input web)
        return
      }
      if (blocker === null) return
      deps.stopBlocker(blocker)
      blocker = null
      for (const [pid, before] of raised) {
        try {
          deps.setPriority(pid, before)
        } catch {
          // đã thoát
        }
      }
      raised.clear()
    }
  }
}
