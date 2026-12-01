import { join } from 'node:path'
import type { InputInfo, StreamSettings } from '../../shared/output'

const FPS = 30

/** Mặc định khi chưa biết codec: giả định VP9/Opus (đường transcode đầy đủ, an toàn nhất). */
const FALLBACK_INPUT: InputInfo = { video: 'vp9', audio: 'opus' }

const AUDIO_FILTER = 'aresample=async=1:first_pts=0'

/** Tham số audio: AAC từ MediaRecorder đi thẳng (copy); Opus thì chuyển sang AAC (rẻ). */
function audioArgs(input: InputInfo, kbps: number): string[] {
  if (input.audio === 'aac') return ['-c:a', 'copy']
  return ['-c:a', 'aac', '-b:a', `${kbps}k`, '-ar', '48000', '-af', AUDIO_FILTER]
}

/**
 * Luồng MediaRecorder -> pipe:0 -> mp4 (H.264 + AAC).
 * H.264 (phần cứng ở renderer): chỉ remux, không mã hoá lại. PTS của MediaRecorder là biến thiên (VFR),
 * mp4 giữ nguyên từng mốc thời gian nên phát mượt; không ép CFR vì `-r`/`-fps_mode cfr` buộc phải encode lại.
 * Các codec khác (VP8/VP9): giải mã + x264 như trước.
 */
export function buildRecordArgs(outPath: string, input: InputInfo = FALLBACK_INPUT): string[] {
  const head = ['-hide_banner', '-y', '-fflags', '+genpts', '-i', 'pipe:0']
  const tail = ['-movflags', '+faststart', outPath]
  if (input.video === 'h264') return [...head, '-c:v', 'copy', ...audioArgs(input, 192), ...tail]
  return [
    ...head,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-fps_mode', 'cfr',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-af', AUDIO_FILTER,
    ...tail
  ]
}

export function joinRtmpUrl(url: string, key: string): string {
  const base = url.trim().replace(/\/+$/, '')
  const k = key.trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return k ? `${base}/${k}` : base
}

/**
 * RTMP/FLV cần H.264 + AAC. Đầu vào H.264 (renderer đã đặt bitrate và khoá keyframe ~1.5 s): copy thẳng.
 * Ngược lại: giải mã VP8/VP9 rồi x264 veryfast, GOP 2 s.
 */
export function buildStreamArgs(s: StreamSettings, input: InputInfo = FALLBACK_INPUT): string[] {
  const head = ['-hide_banner', '-fflags', '+genpts', '-i', 'pipe:0']
  const tail = ['-f', 'flv', joinRtmpUrl(s.url, s.key)]
  if (input.video === 'h264') return [...head, '-c:v', 'copy', ...audioArgs(input, s.audioKbps), ...tail]
  return [
    ...head,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-tune', 'zerolatency',
    '-b:v', `${s.videoKbps}k`,
    '-maxrate', `${s.videoKbps}k`,
    '-bufsize', `${s.videoKbps * 2}k`,
    '-g', String(FPS * 2),
    '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-fps_mode', 'cfr',
    '-c:a', 'aac',
    '-b:a', `${s.audioKbps}k`,
    '-ar', '48000',
    '-af', AUDIO_FILTER,
    ...tail
  ]
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Tokens: yyyy MM dd HH mm ss (giờ địa phương). Trả về tên file có đuôi .mp4, đã loại ký tự cấm. */
export function buildRecordFileName(pattern: string, date: Date): string {
  const tokens: Record<string, string> = {
    yyyy: pad(date.getFullYear(), 4),
    MM: pad(date.getMonth() + 1),
    dd: pad(date.getDate()),
    HH: pad(date.getHours()),
    mm: pad(date.getMinutes()),
    ss: pad(date.getSeconds())
  }
  const base = (pattern.trim() || 'MTMix-yyyyMMdd-HHmmss')
    .replace(/yyyy|MM|dd|HH|mm|ss/g, (t) => tokens[t])
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\.mp4$/i, '')
    .replace(/[. ]+$/, '')
  return `${base || 'MTMix'}.mp4`
}

export function buildRecordPath(folder: string, pattern: string, date: Date): string {
  return join(folder, buildRecordFileName(pattern, date))
}
