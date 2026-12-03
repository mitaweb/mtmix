// Đo nhịp frame của renderer, rẻ và luôn bật: rAF cửa sổ chính, nhịp frame Program của compositor, nhịp copy sang cửa sổ
// output, long task và heap JS. Mỗi giây tổng hợp (summarizeGaps) và gửi main ghi log.
import { summarizeGaps, summarizeInputs } from '@shared/perf'
import { api } from '../bridge'
import { getCompositor } from '../engine/engine'
import { currentOutputDisplayId, programOutput } from '../engine/output/programWindow'
import { getPptLiveState } from '../engine/sources/remote/pptLiveBus'
import { useStore } from '../store/useStore'

const INTERVAL_MS = 1000

export function startPerfMonitor(): () => void {
  let rafGaps: number[] = []
  let progGaps: number[] = []
  let mirrorGaps: number[] = []
  let longMax = 0
  let longCount = 0
  let lastRaf = 0
  let lastProg = 0
  let lastMirror = 0
  let lastTick = performance.now()
  let rafId = 0
  let offProg: (() => void) | null = null

  const onRaf = (): void => {
    const now = performance.now()
    if (lastRaf && document.visibilityState === 'visible') rafGaps.push(now - lastRaf)
    lastRaf = now
    rafId = requestAnimationFrame(onRaf)
  }
  rafId = requestAnimationFrame(onRaf)

  const onProg = (): void => {
    const now = performance.now()
    if (lastProg) progGaps.push(now - lastProg)
    lastProg = now
  }
  const offMirror = programOutput.mirrorFrames.add(() => {
    const now = performance.now()
    if (lastMirror) mirrorGaps.push(now - lastMirror)
    lastMirror = now
  })
  const onVisibility = (): void => {
    lastRaf = 0
  }
  document.addEventListener('visibilitychange', onVisibility)

  let observer: PerformanceObserver | null = null
  try {
    observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        longCount++
        if (e.duration > longMax) longMax = e.duration
      }
    })
    observer.observe({ entryTypes: ['longtask'] })
  } catch {
    observer = null
  }

  const tick = (): void => {
    // Compositor được tạo sau khi monitor khởi động: gắn listener khi nó có mặt.
    if (!offProg) {
      const c = getCompositor()
      if (c) offProg = c.onProgramFrame(onProg)
    }
    const now = performance.now()
    const elapsed = now - lastTick
    lastTick = now
    const mirrorOpen = programOutput.isOpen
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0
    api.perf.sendSample({
      elapsedMs: Math.round(elapsed),
      visible: document.visibilityState === 'visible',
      raf: summarizeGaps(rafGaps, elapsed),
      prog: summarizeGaps(progGaps, elapsed),
      mirror: mirrorOpen ? summarizeGaps(mirrorGaps, elapsed) : null,
      longTasks: { count: longCount, maxMs: Math.round(longMax) },
      heapMB: Math.round(heap / 1048576),
      outputDisplayId: currentOutputDisplayId(),
      inputs: summarizeInputs(useStore.getState().production.inputs, (id) => getPptLiveState(id)?.state)
    })
    rafGaps = []
    progGaps = []
    mirrorGaps = []
    longMax = 0
    longCount = 0
  }
  const timer = window.setInterval(tick, INTERVAL_MS)

  return () => {
    window.clearInterval(timer)
    cancelAnimationFrame(rafId)
    offProg?.()
    offMirror()
    observer?.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
