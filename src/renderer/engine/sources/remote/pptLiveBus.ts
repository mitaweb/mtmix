import { isShowActive, type PptLiveCommand, type PptLiveState } from '@shared/pptLive'
import { remoteApi } from './remoteApi'

// Bus trạng thái trình chiếu PowerPoint: một đăng ký IPC duy nhất, phân phối theo id input.
// Source (quay cửa sổ), ô input, editor và phím tắt cùng đọc ở đây.

const states = new Map<string, PptLiveState>()
const subs = new Map<string, Set<() => void>>()
let off: (() => void) | null = null
const frameSubs = new Map<string, Set<(jpeg: Uint8Array) => void>>()
let persist: ((id: string, slideIndex: number) => void) | null = null
const persistTimers = new Map<string, ReturnType<typeof setTimeout>>()
const lastPersisted = new Map<string, number>()

function notify(id: string): void {
  subs.get(id)?.forEach((f) => f())
}

function ensureBus(): void {
  if (off) return
  const api = remoteApi()
  if (!api) return
  const offFrames = api.powerpoint.live.onFrame((f) => frameSubs.get(f.id)?.forEach((cb) => cb(f.data)))
  const offState = api.powerpoint.live.onState((s) => {
    states.set(s.id, s)
    notify(s.id)
    if (isShowActive(s) && s.slide > 0 && lastPersisted.get(s.id) !== s.slide - 1) {
      lastPersisted.set(s.id, s.slide - 1)
      clearTimeout(persistTimers.get(s.id))
      persistTimers.set(
        s.id,
        setTimeout(() => persist?.(s.id, s.slide - 1), 800)
      )
    }
  })
  off = () => {
    offFrames()
    offState()
  }
}

export function subscribePptFrames(id: string, cb: (jpeg: Uint8Array) => void): () => void {
  ensureBus()
  let set = frameSubs.get(id)
  if (!set) frameSubs.set(id, (set = new Set()))
  const mine = set
  mine.add(cb)
  return () => {
    mine.delete(cb)
    if (mine.size === 0) frameSubs.delete(id)
  }
}

export function getPptLiveState(id: string): PptLiveState | undefined {
  ensureBus()
  return states.get(id)
}

export function subscribePptLive(id: string, cb: () => void): () => void {
  ensureBus()
  let set = subs.get(id)
  if (!set) subs.set(id, (set = new Set()))
  const mine = set
  mine.add(cb)
  return () => {
    mine.delete(cb)
    if (mine.size === 0) subs.delete(id)
  }
}

/** Đăng ký hàm lưu "slide cuối cùng" vào dự án (gọi một lần từ UI gốc). */
export function setPptSlidePersist(fn: ((id: string, slideIndex: number) => void) | null): void {
  persist = fn
}

export function pptLiveSend(id: string, cmd: PptLiveCommand): void {
  void remoteApi()?.powerpoint.live.command(id, cmd)
}

/** Bắt đầu trình chiếu từ slide 1 (như F5). Trả lỗi (tiếng Việt) nếu không bắt đầu được. */
export async function pptLiveStart(id: string, path: string, slide = 1): Promise<string | null> {
  const api = remoteApi()
  if (!api) return 'Input này chỉ chạy trong ứng dụng MTMix.'
  if (!path) return 'Chưa chọn tệp PowerPoint.'
  const r = await api.powerpoint.live.start(id, path, slide)
  return r.ok ? null : (r.error ?? 'Không bắt đầu được trình chiếu.')
}

export function pptLiveEnd(id: string): void {
  pptLiveSend(id, { cmd: 'end' })
}

export function pptLiveStop(id: string): void {
  void remoteApi()?.powerpoint.live.stop(id)
  states.delete(id)
  lastPersisted.delete(id)
  notify(id)
}
