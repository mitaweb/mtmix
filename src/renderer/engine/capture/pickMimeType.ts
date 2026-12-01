/** Preferred MediaRecorder containers/codecs, best first. */
export const MIME_PREFERENCES: readonly string[] = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=h264,opus',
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
