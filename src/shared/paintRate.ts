/**
 * Chính sách tốc độ vẽ của input "Trình duyệt web" (offscreen): trang chỉ cần vẽ nhanh khi đang được nhìn thấy ở cỡ lớn
 * (Program, Preview, overlay đang bật). Chỉ hiện ở thumbnail thì vài khung/giây là đủ; không hiện ở đâu thì chỉ giữ cho trang "sống".
 * Hàm thuần: renderer đo nơi source được vẽ (PaintRateController), main đổi mức thành fps (paintFpsFor).
 */
export type PaintLevel = 'full' | 'thumb' | 'idle'

export const THUMB_FPS = 5
export const IDLE_FPS = 1
/** Rect vẽ có chiều rộng ≥ giá trị này (px canvas) được coi là "lớn" (Program/Preview), nhỏ hơn là thumbnail. */
export const BIG_DRAW_MIN_WIDTH = 480
/** Sau chừng này ms không còn lần vẽ nào ở mức đó thì hạ xuống mức thấp hơn. */
export const LEVEL_HOLD_MS = 1000

export function paintFpsFor(level: PaintLevel, cfgFps: number): number {
  const fps = Math.max(1, Math.round(cfgFps))
  if (level === 'full') return fps
  return Math.min(fps, level === 'thumb' ? THUMB_FPS : IDLE_FPS)
}

export const isBigDraw = (rectWidth: number): boolean => rectWidth >= BIG_DRAW_MIN_WIDTH

/**
 * Máy trạng thái phía renderer. `onDraw` (mỗi lần compositor vẽ source) nâng mức NGAY; `tick` (định kỳ) hạ mức khi hết lần vẽ.
 * Cả hai trả mức mới khi đổi, null nếu giữ nguyên (để chỉ gửi tin khi có thay đổi).
 */
export class PaintRateController {
  private bigAt = Number.NEGATIVE_INFINITY
  private anyAt = Number.NEGATIVE_INFINITY
  private level: PaintLevel

  constructor(initial: PaintLevel = 'full') {
    this.level = initial
  }

  /** Đặt lại mức (khi main dựng lại cửa sổ: mức ban đầu của nó là 'full'). Xoá lịch sử vẽ để không tụt mức ngay. */
  reset(level: PaintLevel): void {
    this.level = level
    this.bigAt = Number.NEGATIVE_INFINITY
    this.anyAt = Number.NEGATIVE_INFINITY
  }

  get current(): PaintLevel {
    return this.level
  }

  onDraw(now: number, big: boolean): PaintLevel | null {
    this.anyAt = now
    if (big) this.bigAt = now
    return this.evaluate(now)
  }

  tick(now: number): PaintLevel | null {
    return this.evaluate(now)
  }

  private evaluate(now: number): PaintLevel | null {
    const next: PaintLevel = now - this.bigAt <= LEVEL_HOLD_MS ? 'full' : now - this.anyAt <= LEVEL_HOLD_MS ? 'thumb' : 'idle'
    if (next === this.level) return null
    this.level = next
    return next
  }
}
