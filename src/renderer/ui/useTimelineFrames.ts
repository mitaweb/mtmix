import { useEffect, useRef } from 'react'
import type { TimelineInfo } from '../engine/sources/types'
import { readTimeline } from '../engine/timelineControl'

/**
 * Gọi `cb` mỗi khung hình với trạng thái timeline hiện tại của input (null nếu chưa sẵn sàng).
 * Không dùng state React: callback tự ghi thẳng vào DOM (ref) để thanh thời gian không kéo cả dải input render lại 60 lần/giây.
 */
export function useTimelineFrames(id: string, cb: (info: TimelineInfo | null) => void): void {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => {
    let raf = 0
    const loop = (): void => {
      ref.current(readTimeline(id))
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [id])
}
