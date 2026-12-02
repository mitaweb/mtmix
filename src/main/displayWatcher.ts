// Theo dõi cắm / rút / đổi cấu hình màn hình (Electron `screen`) và báo renderer, đã debounce
// (Windows bắn nhiều sự kiện liền nhau mỗi lần cắm).
interface ScreenEmitter {
  on(event: string, listener: () => void): unknown
  removeListener(event: string, listener: () => void): unknown
}

const EVENTS = ['display-added', 'display-removed', 'display-metrics-changed'] as const

/**
 * Gọi `notify` sau khi các sự kiện màn hình lắng xuống `delayMs`. display-removed còn gửi ngay một lần:
 * cửa sổ fullscreen của màn vừa rút có thể rơi sang màn chính, cần đóng sớm.
 */
export function watchDisplays(screen: ScreenEmitter, notify: () => void, delayMs = 500): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const schedule = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      notify()
    }, delayMs)
  }
  const handlers = EVENTS.map((ev) => {
    const h = (): void => {
      if (ev === 'display-removed') notify()
      schedule()
    }
    screen.on(ev, h)
    return [ev, h] as const
  })
  return () => {
    if (timer) clearTimeout(timer)
    timer = null
    for (const [ev, h] of handlers) screen.removeListener(ev, h)
  }
}
