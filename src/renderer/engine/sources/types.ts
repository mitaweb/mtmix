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
  /** Gọi khi nguồn đã được mixer nhận: bỏ tắt tiếng phần tử để âm thanh đi qua mixer (không ra loa trực tiếp). */
  onAudioRouted?(): void
}
