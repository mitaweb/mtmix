export interface BackoffOptions {
  baseMs?: number
  maxMs?: number
}

/** Chờ bao lâu trước lần thử thứ `attempt` (0-based): 0.5s, 1s, 2s, 4s, 8s, rồi giữ 10s. */
export function reconnectDelayMs(attempt: number, opts: BackoffOptions = {}): number {
  const base = opts.baseMs ?? 500
  const max = opts.maxMs ?? 10_000
  const a = Number.isFinite(attempt) && attempt > 0 ? Math.floor(attempt) : 0
  return Math.min(max, base * 2 ** Math.min(a, 30))
}

/** Bậc backoff kế tiếp sau một lần chạy kéo dài `ranMs`: chạy đủ ổn định thì reset về 0. */
export function nextAttempt(prev: number, ranMs: number, stableMs = 10_000): number {
  return ranMs >= stableMs ? 0 : prev + 1
}
