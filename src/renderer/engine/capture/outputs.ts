// Điều phối ghi hình / stream ở renderer: mỗi đích một ProgramCapture riêng, gửi chunk sang main (ffmpeg).
// Thứ tự: main start (mở ffmpeg) -> bắt đầu MediaRecorder (chunk đầu mang header WebM) -> ... ->
// dừng recorder (xả chunk cuối) -> main stop (đóng stdin, chờ ffmpeg ghi xong file).

import type { OutputState } from '@shared/output'
import type { OutputApi } from '@shared/types'
import { api } from '../../bridge'
import { IDLE_OUTPUT, isOutputActive, type OutputKind } from '../../store/outputs'
import { useStore } from '../../store/useStore'
import { getMixer } from '../audio/router'
import { programCanvas } from '../engine'
import { ProgramCapture } from './ProgramCapture'

const channels: Record<OutputKind, () => OutputApi> = {
  record: () => api.record,
  stream: () => api.stream
}

const captures: Partial<Record<OutputKind, ProgramCapture>> = {}
const starting = new Set<OutputKind>()
let subscribed = false

const current = (kind: OutputKind): OutputState => useStore.getState().outputs[kind]

function haltCapture(kind: OutputKind): Promise<void> {
  const c = captures[kind]
  delete captures[kind]
  return c ? c.dispose() : Promise.resolve()
}

/** Đăng ký nhận trạng thái từ main một lần; nếu ffmpeg chết giữa chừng thì dừng recorder. */
export function initOutputs(): void {
  if (subscribed) return
  subscribed = true
  for (const kind of ['record', 'stream'] as const) {
    channels[kind]().onStatus((s) => {
      useStore.getState().setOutputState(kind, s)
      if ((s.status === 'error' || s.status === 'idle') && captures[kind]) void haltCapture(kind)
    })
  }
}

export interface StartOptions {
  /** Bitrate video đầu ra mong muốn (bps). */
  videoBitsPerSecond?: number
  audioBitsPerSecond?: number
}

/** Bitrate ghi hình khi đầu vào là H.264 phần cứng (copy thẳng, không nén lại): cao hơn x264 CRF 20 để giữ chất lượng. */
export const RECORD_VIDEO_BPS = 12_000_000
export const RECORD_AUDIO_BPS = 192_000

export async function startOutput(kind: OutputKind, opts: StartOptions = {}): Promise<{ ok: boolean; error?: string; path?: string }> {
  if (starting.has(kind) || captures[kind] || isOutputActive(current(kind).status)) return { ok: false, error: 'Đang chạy rồi.' }
  starting.add(kind)
  const ch = channels[kind]()
  try {
    // Âm thanh: AudioContext phải chạy trước khi ghi (nút bấm là cử chỉ người dùng).
    const mixer = getMixer()
    await mixer.resume().catch(() => undefined)

    useStore.getState().setOutputState(kind, { status: 'starting', logTail: [], startedAt: Date.now() })
    const res = await ch.start()
    if (!res.ok) {
      useStore.getState().setOutputState(kind, { status: 'error', error: res.error ?? 'Không khởi động được.', logTail: [] })
      return res
    }
    const capture = new ProgramCapture(programCanvas, mixer.output, { ...opts, kind })
    captures[kind] = capture
    capture.start((bytes) => ch.chunk(bytes))
    return res
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    await haltCapture(kind)
    await ch.stop().catch(() => undefined)
    useStore.getState().setOutputState(kind, { status: 'error', error, logTail: [] })
    return { ok: false, error }
  } finally {
    starting.delete(kind)
  }
}

export async function stopOutput(kind: OutputKind): Promise<void> {
  const ch = channels[kind]()
  await haltCapture(kind) // xả hết chunk trước khi đóng ffmpeg
  const final = await ch.stop().catch(() => IDLE_OUTPUT)
  // Giữ lại lỗi (nếu có) để hiển thị; còn lại về idle.
  useStore.getState().setOutputState(kind, final.status === 'error' ? final : { ...IDLE_OUTPUT, logTail: final.logTail })
}

export function isOutputRunning(kind: OutputKind): boolean {
  return !!captures[kind] || starting.has(kind)
}

/** Bắt đầu ghi / stream với bitrate lấy từ cài đặt (dùng chung nút bấm và phím tắt). */
export function startOutputFromSettings(kind: OutputKind): Promise<{ ok: boolean; error?: string; path?: string }> {
  const { stream } = useStore.getState().settings
  return startOutput(
    kind,
    kind === 'stream'
      ? { videoBitsPerSecond: stream.bitrateKbps * 1000, audioBitsPerSecond: stream.audioKbps * 1000 }
      : { videoBitsPerSecond: RECORD_VIDEO_BPS, audioBitsPerSecond: RECORD_AUDIO_BPS }
  )
}
