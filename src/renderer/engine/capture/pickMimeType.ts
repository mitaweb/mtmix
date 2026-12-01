/**
 * Preferred MediaRecorder containers/codecs, best first.
 * H.264 first: Chromium encodes it with the platform (hardware) encoder and ffmpeg can then just remux it
 * (record) or copy it into FLV (stream) instead of decoding + re-encoding. fMP4 + AAC carries High profile
 * and lets ffmpeg copy the audio too; webm/h264 is the fallback container. VP9/VP8 need a full x264 transcode (VP9 first: measured no costlier than VP8, whose software encoder lands in the renderer).
 */
export const MIME_PREFERENCES: readonly string[] = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/webm;codecs=h264,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
]

/** Pure: first preference the platform supports, or null. `isSupported` is typically MediaRecorder.isTypeSupported. */
export function pickMimeType(
  isSupported: (mime: string) => boolean,
  preferences: readonly string[] = MIME_PREFERENCES
): string | null {
  for (const m of preferences) {
    try {
      if (isSupported(m)) return m
    } catch {
      /* a throwing probe counts as unsupported */
    }
  }
  return null
}

export function isH264Mime(mime: string): boolean {
  return /avc1|avc3|h264/i.test(mime)
}

/**
 * MediaRecorder bitrate for a target output bitrate. H.264 is copied as-is, so the target is the real
 * output bitrate; VP8/VP9 are only an intermediate that x264 re-encodes, so give them 50% headroom.
 */
export function bitrateFor(mime: string, targetBps: number): number {
  return isH264Mime(mime) ? targetBps : Math.round(targetBps * 1.5)
}

/** Keyframe interval (ms) requested from the encoder. Streams need a GOP <= 2 s even when frames are sparse. */
export function keyFrameIntervalMs(kind: 'record' | 'stream'): number {
  return kind === 'stream' ? 1500 : 2000
}
