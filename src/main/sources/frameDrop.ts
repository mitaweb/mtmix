export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface FramePolicyState {
  /** Số khung đã gửi mà renderer chưa ack. */
  inFlight: number
  maxInFlight: number
  lastSentAt: number
  minIntervalMs: number
  /** Vùng bẩn đã bị bỏ qua, phải gộp vào khung gửi kế tiếp. */
  pending: Rect | null
}

export type FrameDecision = { action: 'send'; rect: Rect; pending: null } | { action: 'drop'; pending: Rect | null }

export const rectArea = (r: Rect): number => Math.max(0, r.w) * Math.max(0, r.h)

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

function clip(r: Rect, frame: { w: number; h: number }): Rect | null {
  const x0 = Math.max(0, Math.floor(r.x))
  const y0 = Math.max(0, Math.floor(r.y))
  const x1 = Math.min(frame.w, Math.ceil(r.x + r.w))
  const y1 = Math.min(frame.h, Math.ceil(r.y + r.h))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

/**
 * Quyết định gửi hay bỏ một khung `paint`: bỏ khi renderer chưa theo kịp (inFlight đầy) hoặc khung đến
 * dày hơn fps đích; vùng bẩn bị bỏ được gộp vào khung sau. Gửi toàn khung khi vùng bẩn > 50% diện tích.
 */
export function decideFrame(state: FramePolicyState, dirty: Rect, frame: { w: number; h: number }, now: number): FrameDecision {
  const merged = unionRect(state.pending, clip(dirty, frame))
  if (!merged) return { action: 'drop', pending: state.pending }
  if (state.inFlight >= state.maxInFlight || now - state.lastSentAt < state.minIntervalMs) {
    return { action: 'drop', pending: merged }
  }
  const full: Rect = { x: 0, y: 0, w: frame.w, h: frame.h }
  const rect = rectArea(merged) > rectArea(full) / 2 ? full : merged
  return { action: 'send', rect, pending: null }
}

export interface MailboxDeps<T> {
  /** Gửi một khung (async); chịu trách nhiệm giải phóng nó khi xong, kể cả khi lỗi. */
  send(item: T): Promise<void>
  /** Giải phóng khung không bao giờ được gửi (bị thay bằng khung mới hơn, hoặc hộp đã đóng). */
  discard(item: T): void
  onError?(err: unknown): void
}

/**
 * "Hộp thư một ô" cho khung GPU (shared texture): tối đa `maxInFlight` khung đang gửi; khi đầy, chỉ giữ MỘT khung mới nhất
 * (khung cũ hơn bị bỏ và giải phóng ngay vì texture có hạn). Khung giữ được gửi ngay khi một lần gửi xong, nên khung cuối
 * của một chuyển động luôn đến nơi dù không còn `paint` nào sau đó.
 */
export class FrameMailbox<T> {
  private inFlight = 0
  private held: T | null = null
  private closed = false
  sent = 0
  replaced = 0

  constructor(
    private readonly deps: MailboxDeps<T>,
    private readonly maxInFlight = 2
  ) {}

  push(item: T): void {
    if (this.closed) {
      this.deps.discard(item)
      return
    }
    if (this.inFlight < this.maxInFlight) {
      this.dispatch(item)
      return
    }
    if (this.held !== null) {
      this.replaced += 1
      this.deps.discard(this.held)
    }
    this.held = item
  }

  close(): void {
    this.closed = true
    if (this.held !== null) this.deps.discard(this.held)
    this.held = null
  }

  private dispatch(item: T): void {
    this.inFlight += 1
    this.sent += 1
    let p: Promise<void>
    try {
      p = this.deps.send(item)
    } catch (err) {
      p = Promise.reject(err)
    }
    void p
      .catch((err) => this.deps.onError?.(err))
      .finally(() => {
        this.inFlight -= 1
        const next = this.held
        this.held = null
        if (next === null) return
        if (this.closed) this.deps.discard(next)
        else this.dispatch(next)
      })
  }
}
