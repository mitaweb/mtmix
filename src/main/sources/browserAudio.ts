/** Thời gian một yêu cầu "armAudio" còn hiệu lực trước khi renderer gọi getDisplayMedia. */
export const ARM_TTL_MS = 8000

/**
 * Ô chờ duy nhất: renderer báo (armAudio) input nào sắp xin âm thanh, rồi gọi getDisplayMedia;
 * handler của session lấy id ra bằng take(). Mỗi lần arm chỉ phục vụ được đúng một yêu cầu và hết hạn sau ARM_TTL_MS,
 * nên lời gọi getDisplayMedia lạ (không qua arm) luôn bị từ chối. Renderer tự xếp hàng để không arm chồng lên nhau.
 */
export class PendingCapture {
  private id: string | null = null
  private expiresAt = 0

  constructor(private readonly now: () => number = Date.now) {}

  arm(id: string): void {
    this.id = id
    this.expiresAt = this.now() + ARM_TTL_MS
  }

  take(): string | null {
    const id = this.id
    this.id = null
    return id !== null && this.now() <= this.expiresAt ? id : null
  }

  cancel(id: string): void {
    if (this.id === id) this.id = null
  }
}
