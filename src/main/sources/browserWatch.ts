// Phần thuần của "Tự tải lại khi tệp thay đổi": lọc sự kiện của fs.watch và gộp (debounce) các lần ghi dồn dập.
// Phần dính vào fs/electron nằm ở browserHost.ts.

export const BROWSER_WATCH_DEBOUNCE_MS = 300

const IGNORED_SEGMENTS = new Set(['.git', 'node_modules'])
const IGNORED_NAMES = new Set(['4913', '.ds_store', 'thumbs.db', 'desktop.ini'])
const IGNORED_EXT = /\.(?:swp|swx|swo|tmp|crdownload|part|log)$/i

/**
 * true nếu thay đổi này là tệp tạm/swap của trình soạn thảo, tệp hệ thống hay thư mục công cụ (không đáng tải lại).
 * `filename` là đường dẫn tương đối fs.watch báo (có thể null/rỗng: coi là thay đổi thật).
 */
export function shouldIgnoreChange(filename: string | null | undefined): boolean {
  if (!filename) return false
  const parts = filename.split(/[\\/]+/).filter(Boolean)
  if (parts.some((p) => IGNORED_SEGMENTS.has(p.toLowerCase()) || p.startsWith('~$'))) return true
  const name = parts[parts.length - 1] ?? ''
  const lower = name.toLowerCase()
  return (
    IGNORED_NAMES.has(lower) ||
    name.endsWith('~') ||
    name.startsWith('.#') ||
    (name.startsWith('#') && name.endsWith('#') && name.length > 1) ||
    IGNORED_EXT.test(name)
  )
}

export interface Debouncer {
  trigger(): void
  cancel(): void
}

/** Debounce kiểu "trailing": gọi `fn` một lần sau khi `ms` trôi qua mà không có trigger mới. */
export function createDebouncer(fn: () => void, ms: number): Debouncer {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    trigger() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        fn()
      }, ms)
    },
    cancel() {
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}
