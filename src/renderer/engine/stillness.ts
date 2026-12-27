// Nhận biết hình đứng yên (slide, ảnh, tiêu đề, video đang dừng) để không vẽ / gửi lại cùng một khung. Thuần, không DOM.

/** Phải yên từng này ms mới coi là đứng yên: trình duyệt giải mã trước nên khung đếm được có thể lên hình trễ một chút. */
export const SETTLE_MS = 500
/** Hình đứng yên vẫn được làm tươi mỗi giây một lần, để không bao giờ kẹt hình cũ. */
export const STILL_REFRESH_MS = 1000

export class StillDetector {
  private key: string | null = null
  private since = 0

  /** `key` = chữ ký nội dung đang hiện; null = luôn coi là đang chuyển động. */
  update(key: string | null, now: number): boolean {
    if (key === null || key !== this.key) {
      this.key = key
      this.since = now
      return false
    }
    return now - this.since >= SETTLE_MS
  }
}

export interface VideoLike {
  readonly currentTime: number
  readonly paused: boolean
  readonly seeking: boolean
  readonly readyState: number
  getVideoPlaybackQuality?: () => { totalVideoFrames: number }
}

/** Chữ ký khung của <video>: số khung đã nhận (không phụ thuộc rAF nên đúng cả khi cửa sổ thu nhỏ). null = không chắc. */
export function videoRevision(v: VideoLike): string | null {
  const frames = v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0
  if (frames <= 0 || v.seeking || v.readyState < 2) return null
  return v.paused ? `${frames}@${v.currentTime}` : String(frames)
}
