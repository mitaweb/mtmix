// Logic thuần cho MediaSource: nhận biết track trong init segment và quyết định cắt buffer / tua về mép trực tiếp.

export const MSE_VIDEO_CODEC = 'avc1.42E028' // H.264 baseline level 4.0 (khớp -profile:v baseline -level:v 4.0)
export const MSE_AUDIO_CODEC = 'mp4a.40.2' // AAC-LC

export function MSE_CODECS(video: boolean, audio: boolean): string {
  const codecs = [video ? MSE_VIDEO_CODEC : '', audio ? MSE_AUDIO_CODEC : ''].filter(Boolean).join(', ')
  return `video/mp4; codecs="${codecs}"`
}

const fourcc = (b: Uint8Array, i: number): string => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3])

/**
 * Quét init segment (ftyp+moov) tìm hdlr 'vide' / 'soun'. null nếu chưa thấy moov
 * (chưa đủ dữ liệu). Nhờ đó dùng đúng chuỗi codec kể cả nguồn không có tiếng.
 */
export function detectTracks(init: Uint8Array): { video: boolean; audio: boolean } | null {
  let hasMoov = false
  let video = false
  let audio = false
  for (let i = 4; i + 4 <= init.length; i++) {
    const t = fourcc(init, i)
    if (t === 'moov') hasMoov = true
    else if (t === 'hdlr' && i + 16 <= init.length) {
      const h = fourcc(init, i + 12)
      if (h === 'vide') video = true
      else if (h === 'soun') audio = true
    }
  }
  return hasMoov ? { video, audio } : null
}

/** Độ trễ (giây) mà trên đó phải tua thẳng tới mép trực tiếp. */
export const SEEK_LATENCY_SEC = 1.0
/** Mép trực tiếp mong muốn sau khi tua: cách cuối buffer bấy nhiêu giây. */
export const TARGET_LATENCY_SEC = 0.3
/** Trên ngưỡng này (nhưng dưới SEEK) thì phát nhanh nhẹ để đuổi kịp. */
export const CATCHUP_LATENCY_SEC = 0.6
export const CATCHUP_RATE = 1.1
/** Giữ lại bấy nhiêu giây đã phát; chỉ cắt khi dư hơn 2 lần mức này (tránh cắt từng khung). */
export const BACK_BUFFER_SEC = 3

export interface BufferPlan {
  /** Xoá dữ liệu trước mốc này (giây), null = không cần. */
  removeBefore: number | null
  seekTo: number | null
  playbackRate: number
}

export function planBuffer(s: { currentTime: number; buffered: Array<[number, number]> }): BufferPlan {
  const { currentTime: cur, buffered } = s
  const none: BufferPlan = { removeBefore: null, seekTo: null, playbackRate: 1 }
  if (buffered.length === 0) return none

  const removeBefore = buffered[0][0] < cur - 2 * BACK_BUFFER_SEC ? cur - BACK_BUFFER_SEC : null

  const containing = buffered.find(([a, b]) => cur >= a - 0.05 && cur <= b)
  const last = buffered[buffered.length - 1]
  if (!containing) {
    // Đang ở trước đoạn buffer kế tiếp (bị cắt hoặc khe hở): nhảy vào đầu đoạn đó.
    const ahead = buffered.find(([a]) => a > cur)
    if (ahead) return { removeBefore, seekTo: ahead[0] + 0.001, playbackRate: 1 }
    return { removeBefore, seekTo: null, playbackRate: 1 } // cạn buffer: chờ dữ liệu mới
  }
  const latency = last[1] - cur
  if (latency > SEEK_LATENCY_SEC) return { removeBefore, seekTo: last[1] - TARGET_LATENCY_SEC, playbackRate: 1 }
  if (latency > CATCHUP_LATENCY_SEC) return { removeBefore, seekTo: null, playbackRate: CATCHUP_RATE }
  return { removeBefore, seekTo: null, playbackRate: 1 }
}
