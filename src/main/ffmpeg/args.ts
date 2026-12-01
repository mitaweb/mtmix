import { join } from 'node:path'
import type { StreamSettings } from '../../shared/output'

const FPS = 30

/** webm (VP9/Opus) từ pipe:0 -> mp4 H.264 + AAC. MediaRecorder cho PTS biến thiên, không có duration. */
export function buildRecordArgs(outPath: string): string[] {
  return [
    '-hide_banner',
    '-y',
    '-fflags', '+genpts',
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-fps_mode', 'cfr',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-af', 'aresample=async=1:first_pts=0',
    '-movflags', '+faststart',
    outPath
  ]
}

export function joinRtmpUrl(url: string, key: string): string {
  const base = url.trim().replace(/\/+$/, '')
  const k = key.trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return k ? `${base}/${k}` : base
}

export function buildStreamArgs(s: StreamSettings): string[] {
  return [
    '-hide_banner',
    '-fflags', '+genpts',
    '-i', 'pipe:0',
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
    '-af', 'aresample=async=1:first_pts=0',
    '-f', 'flv',
    joinRtmpUrl(s.url, s.key)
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
