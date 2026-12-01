import { join } from 'node:path'
import type { OutputSettings } from '../shared/output'
import type { AppSettings } from '../shared/types'

export const DEFAULT_RECORD_PATTERN = 'MTMix-yyyyMMdd-HHmmss'
const MIN_VIDEO_KBPS = 500
const MIN_AUDIO_KBPS = 64

const clampKbps = (n: number, min: number, fallback: number): number =>
  Number.isFinite(n) && n >= min ? Math.round(n) : fallback

/** Cài đặt lưu trên đĩa -> cài đặt cho module ffmpeg. `videosDir` = thư mục Videos của hệ điều hành. */
export function toOutputSettings(s: AppSettings, videosDir: string): OutputSettings {
  const ffmpegPath = s.ffmpegPath.trim()
  return {
    record: {
      folder: s.recordDir.trim() || join(videosDir, 'MTMix'),
      fileNamePattern: s.recordPattern.trim() || DEFAULT_RECORD_PATTERN
    },
    stream: {
      url: s.stream.url.trim(),
      key: s.stream.key.trim(),
      videoKbps: clampKbps(s.stream.bitrateKbps, MIN_VIDEO_KBPS, 4500),
      audioKbps: clampKbps(s.stream.audioKbps, MIN_AUDIO_KBPS, 160)
    },
    ffmpegPath: ffmpegPath || undefined
  }
}
