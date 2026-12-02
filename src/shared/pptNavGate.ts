import type { PptLiveCommand } from './pptLive'

// Chính sách hàng chờ lệnh điều hướng PowerPoint (thuần): tại một thời điểm chỉ MỘT lệnh điều hướng ở trong script
// (đến khi script báo ack: lời gọi COM Next/Previous... đã trả về), các lệnh sau xếp hàng tối đa `cap` bước.
// Hàng chờ có hạn để PowerPoint đang bận (slide có video/hiệu ứng, lời gọi COM bị chặn 1-3 s) không bị dồn hàng chục
// lệnh rồi phát lại thành một loạt nhảy slide. Bước thừa bị bỏ: chỉ xảy ra khi PowerPoint đang bận, tối đa mất
// (số bấm - 1 đang chạy - cap) bước.

export const NAV_PENDING_CAP = 1
/** Quá hạn này mà chưa có ack thì coi lệnh đã xong (script treo/mất ack) để cổng không kẹt vĩnh viễn. */
export const NAV_STALE_MS = 5000

const STEP = new Set<PptLiveCommand['cmd']>(['next', 'previous'])
const JUMP = new Set<PptLiveCommand['cmd']>(['first', 'last', 'goto'])
const RESET = new Set<PptLiveCommand['cmd']>(['start', 'end', 'quit'])

export interface NavGateOptions {
  cap?: number
  staleMs?: number
}

export class PptNavGate {
  private inflight = false
  private sentAt = 0
  private pending: PptLiveCommand[] = []
  private readonly cap: number
  private readonly staleMs: number

  constructor(opts: NavGateOptions = {}) {
    this.cap = Math.max(0, opts.cap ?? NAV_PENDING_CAP)
    this.staleMs = opts.staleMs ?? NAV_STALE_MS
  }

  /** Lệnh cần ghi vào script ngay bây giờ (có thể rỗng nếu bị xếp hàng/bỏ). */
  submit(cmd: PptLiveCommand, now: number): PptLiveCommand[] {
    if (RESET.has(cmd.cmd)) {
      this.inflight = false
      this.pending = []
      return [cmd]
    }
    const isStep = STEP.has(cmd.cmd)
    if (!isStep && !JUMP.has(cmd.cmd)) return [cmd]

    if (this.inflight && now - this.sentAt >= this.staleMs) {
      this.inflight = false
      this.pending = []
    }
    if (!this.inflight) return [this.dispatch(cmd, now)]

    if (isStep) {
      this.pending.push(cmd)
      while (this.pending.length > this.cap) this.pending.shift()
    } else {
      this.pending = this.cap > 0 ? [cmd] : []
    }
    return []
  }

  /** Script báo đã xong một lệnh điều hướng: trả bước chờ kế tiếp (nếu có). */
  ack(now: number): PptLiveCommand[] {
    this.inflight = false
    const n = this.pending.shift()
    return n ? [this.dispatch(n, now)] : []
  }

  private dispatch(cmd: PptLiveCommand, now: number): PptLiveCommand {
    this.inflight = true
    this.sentAt = now
    return cmd
  }
}
