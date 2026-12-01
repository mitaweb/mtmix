import { NO_ELECTRON_MESSAGE, remoteApi } from './remoteApi'

/**
 * Lấy âm thanh của trang offscreen (input Trình duyệt web) thành MediaStreamTrack.
 * Main đặt handler getDisplayMedia cho session cửa sổ chính, trả về frame chính của trang (capture âm thanh theo frame,
 * giống tab capture). Handler chỉ phục vụ id đã được "arm" trước bằng IPC nên các lời gọi khác bị từ chối.
 */

/** Tắt xử lý giọng nói: AGC/NS làm méo và hạ dần tiếng nhạc/âm báo của trang. */
export const BROWSER_AUDIO_CONSTRAINTS = { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as const

export const ACQUIRE_TIMEOUT_MS = 10_000
export const MAX_AUDIO_ATTEMPTS = 5

export type AudioAcquire = { ok: true; track: MediaStreamTrack } | { ok: false; error: string }

/** Chờ trước lần thử lại thứ `attempt` (bắt đầu từ 1): 1s, 2s, 4s, 8s … tối đa 8s. */
export function retryDelayMs(attempt: number): number {
  return Math.min(8000, 1000 * 2 ** Math.max(0, attempt - 1))
}

export function describeCaptureError(name: string | undefined): string {
  switch (name) {
    case 'NotAllowedError':
      return 'Không lấy được âm thanh trang web (bị từ chối).'
    case 'NotFoundError':
    case 'NotReadableError':
    case 'AbortError':
      return 'Không lấy được âm thanh trang web (trang chưa sẵn sàng).'
    default:
      return 'Không lấy được âm thanh trang web.'
  }
}

// getDisplayMedia dùng chung một ô "arm" ở main: xếp hàng để nhiều input không giành nhau.
let chain: Promise<unknown> = Promise.resolve()

export function acquireBrowserAudio(id: string): Promise<AudioAcquire> {
  const run = chain.then(() => acquireNow(id))
  chain = run.catch(() => undefined)
  return run
}

async function acquireNow(id: string): Promise<AudioAcquire> {
  const api = remoteApi()
  if (!api) return { ok: false, error: NO_ELECTRON_MESSAGE }
  const armed = (await api.browser.armAudio?.(id)) ?? { ok: false, error: NO_ELECTRON_MESSAGE }
  if (!armed.ok) return { ok: false, error: armed.error ?? 'Trang web chưa sẵn sàng để lấy âm thanh.' }

  let stream: MediaStream
  try {
    stream = await withTimeout(
      navigator.mediaDevices.getDisplayMedia({ audio: BROWSER_AUDIO_CONSTRAINTS, video: true }),
      ACQUIRE_TIMEOUT_MS
    )
  } catch (e) {
    return { ok: false, error: describeCaptureError((e as { name?: string } | null)?.name) }
  }
  // getDisplayMedia bắt buộc có video; khung hình đã có qua paint nên bỏ ngay track video.
  for (const v of stream.getVideoTracks()) {
    v.stop()
    stream.removeTrack(v)
  }
  const track = stream.getAudioTracks()[0]
  if (!track) return { ok: false, error: 'Trang web không cung cấp âm thanh.' }
  return { ok: true, track }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'AbortError' })), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      }
    )
  })
}
