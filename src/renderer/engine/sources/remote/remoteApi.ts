import type { RemoteInputsApi, StreamChunkMsg, StreamStatus } from '@shared/remoteInputs'

/** `window.mtmix.remote` (preload). null khi chạy renderer trong trình duyệt thường. */
export function remoteApi(): RemoteInputsApi | null {
  return (window as unknown as { mtmix?: { remote?: RemoteInputsApi } }).mtmix?.remote ?? null
}

export const NO_ELECTRON_MESSAGE = 'Input này chỉ chạy trong ứng dụng MTMix.'

// ---- Bus luồng mạng: một đăng ký IPC duy nhất, phân phối theo id (nhiều source + editor cùng nghe).
interface StreamListener {
  onData?: (msg: StreamChunkMsg) => void
  onStatus?: (s: StreamStatus) => void
}
const listeners = new Map<string, Set<StreamListener>>()
const statuses = new Map<string, StreamStatus>()
const statusSubs = new Set<() => void>()
let unsubscribeIpc: (() => void) | null = null

function ensureBus(): void {
  if (unsubscribeIpc) return
  const api = remoteApi()
  if (!api) return
  const offData = api.stream.onData((m) => listeners.get(m.id)?.forEach((l) => l.onData?.(m)))
  const offStatus = api.stream.onStatus((s) => {
    statuses.set(s.id, s)
    listeners.get(s.id)?.forEach((l) => l.onStatus?.(s))
    statusSubs.forEach((f) => f())
  })
  unsubscribeIpc = () => {
    offData()
    offStatus()
  }
}

export function subscribeStream(id: string, l: StreamListener): () => void {
  ensureBus()
  let set = listeners.get(id)
  if (!set) listeners.set(id, (set = new Set()))
  const mine = set
  mine.add(l)
  return () => {
    mine.delete(l)
    if (mine.size === 0) listeners.delete(id)
  }
}

export function getStreamStatus(id: string): StreamStatus | undefined {
  return statuses.get(id)
}

/** Dùng với useSyncExternalStore ở editor. */
export function subscribeStreamStatuses(cb: () => void): () => void {
  ensureBus()
  statusSubs.add(cb)
  return () => void statusSubs.delete(cb)
}
