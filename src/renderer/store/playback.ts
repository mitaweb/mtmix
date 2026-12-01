// Tự phát / tự dừng video và danh sách phát theo Program (kiểu vMix). Thuần: so sánh hai trạng thái
// sản xuất rồi trả về lệnh; việc áp lệnh vào cấu hình input làm qua applyPlayback (reducer).

import type { InputConfig } from '@shared/types'
import type { ProductionState } from './production'

export interface PlaybackOptions {
  autoPlay: boolean
  autoPause: boolean
  autoRestart: boolean
}

export const DEFAULT_PLAYBACK_OPTIONS: PlaybackOptions = { autoPlay: true, autoPause: true, autoRestart: false }

export type PlaybackAction = 'play' | 'pause' | 'restart'
export interface PlaybackCommand {
  id: string
  action: PlaybackAction
}

type Live = Pick<ProductionState, 'programId' | 'transition' | 'overlays'>

/** Input đang "lên sóng": Program, hai đầu transition đang chạy, và các overlay đang bật. */
export function liveIds(s: Live): Set<string> {
  const ids = new Set<string>()
  if (s.programId) ids.add(s.programId)
  if (s.transition) {
    if (s.transition.fromId) ids.add(s.transition.fromId)
    ids.add(s.transition.toId)
  }
  for (const o of s.overlays) if (o.on && o.inputId) ids.add(o.inputId)
  return ids
}

const isPlayable = (i: InputConfig): i is Extract<InputConfig, { kind: 'video' | 'list' }> => i.kind === 'video' || i.kind === 'list'

/**
 * Lệnh cần thực hiện khi chuyển từ `prev` sang `next`: input vừa lên sóng -> phát (hoặc phát lại từ đầu),
 * input vừa rời sóng -> dừng. Chỉ xét video / list có trong `next`; tuỳ chọn đọc từ cấu hình của chúng.
 */
export function playbackCommands(prev: Live, next: Live & { inputs: InputConfig[] }): PlaybackCommand[] {
  const before = liveIds(prev)
  const after = liveIds(next)
  const entering: PlaybackCommand[] = []
  const leaving: PlaybackCommand[] = []
  for (const input of next.inputs) {
    if (!isPlayable(input)) continue
    const was = before.has(input.id)
    const is = after.has(input.id)
    if (is && !was && input.autoPlay) entering.push({ id: input.id, action: input.autoRestart ? 'restart' : 'play' })
    else if (was && !is && input.autoPause) leaving.push({ id: input.id, action: 'pause' })
  }
  return [...entering, ...leaving]
}

/** Áp lệnh vào cấu hình: cùng trường `playing` mà nút Phát/Dừng của ô input và hộp thuộc tính đang dùng. */
export function applyPlayback(inputs: InputConfig[], commands: PlaybackCommand[]): InputConfig[] {
  if (commands.length === 0) return inputs
  const byId = new Map(commands.map((c) => [c.id, c.action]))
  let changed = false
  const out = inputs.map((i) => {
    const action = byId.get(i.id)
    if (!action || !isPlayable(i)) return i
    if (action === 'restart') {
      changed = true
      return { ...i, restartToken: i.restartToken + 1, playing: true }
    }
    const playing = action === 'play'
    if (i.playing === playing) return i
    changed = true
    return { ...i, playing }
  })
  return changed ? out : inputs
}

/** mm:ss (làm tròn lên: còn 0,3 giây vẫn hiện 00:01). */
export function formatRemaining(sec: number): string {
  const t = Math.max(0, Math.ceil(sec))
  const m = Math.floor(t / 60)
  return `${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
