import type { InputConfig } from '@shared/types'
import type { AudioSource } from '../audio/AudioMixer'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type SourceStatus = 'loading' | 'ready' | 'error'

/** Giao diện chung của mọi loại input (xem SPEC: engine/sources). */
export interface InputSource {
  readonly id: string
  readonly status: SourceStatus
  /** Vẽ vào `rect` của ctx. Mọi kích thước tính theo rect (để vẽ thumbnail cùng code). */
  draw(ctx: CanvasRenderingContext2D, rect: Rect, alpha: number): void
  /** Áp cấu hình mới tại chỗ. Trả false nếu phải tạo lại source (đổi file/thiết bị). */
  update(config: InputConfig): boolean
  dispose(): void
  /**
   * Nguồn âm thanh để AudioMixer nối vào (phần tử <video> hoặc MediaStream có audio track).
   * null/undefined = chưa có hoặc input không có tiếng. Giá trị có thể đổi theo thời gian (camera mở async).
   */
  readonly audioSource?: AudioSource | null
  /**
   * Chữ ký nội dung hiện tại: giữ nguyên khi hình không đổi, để compositor bỏ vẽ thừa. Không khai báo hoặc trả null =
   * coi như luôn chuyển động (an toàn).
   */
  revision?(): string | number | null
  /** Gọi khi nguồn đã được mixer nhận: bỏ tắt tiếng phần tử để âm thanh đi qua mixer (không ra loa trực tiếp). */
  onAudioRouted?(): void
}

/** Ảnh chụp trạng thái timeline của một source phát tệp (video / danh sách / âm thanh). */
export interface TimelineInfo {
  position: number
  duration: number
  /** Đang phát thật (không tạm dừng, chưa hết). */
  playing: boolean
  /** Điểm vào / ra (giây); 0 = không đặt. */
  inSec: number
  outSec: number
  /** fps ước lượng của video; null khi chưa biết. */
  fps: number | null
  /** Danh sách phát: mục hiện tại (0-based) và tổng số mục. */
  itemIndex?: number
  itemCount?: number
}

/** Source có thanh thời gian. Vị trí là trạng thái lúc chạy, không đi qua store. */
export interface SeekableSource {
  getTimeline(): TimelineInfo | null
  /** Tua tới `sec` (đã kẹp). `fast`: kéo thả, cho phép tua gần đúng để mượt. */
  seek(sec: number, opts?: { fast?: boolean }): void
}

export function isSeekable(s: unknown): s is SeekableSource {
  return !!s && typeof (s as SeekableSource).getTimeline === 'function' && typeof (s as SeekableSource).seek === 'function'
}
