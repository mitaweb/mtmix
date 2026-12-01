import type { Rng } from './playlist'
import type { Now } from './clock'
import type { InputSource } from './types'

/** Phụ thuộc tiêm vào các source bổ sung (mọi trường đều tuỳ chọn). */
export interface ExtraSourceDeps {
  /** Source ghi ngược trạng thái runtime vào cấu hình input (vd. danh sách phát tự chuyển mục). */
  patchInput?: (id: string, patch: Record<string, unknown>) => void
  /** Tra source của input khác (cho input ảo). Trả null nếu không có. */
  resolveSource?: (id: string) => InputSource | null
  /** Đồng hồ đơn điệu, mặc định performance.now. */
  now?: Now
  /** Giờ thật (epoch ms) cho đồng hồ treo tường, mặc định Date.now. */
  wallNow?: () => number
  rng?: Rng
}
