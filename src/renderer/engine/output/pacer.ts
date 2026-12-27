const PHASE_PULL = 0.15

/**
 * Chọn khung theo lịch cố định `fps` lần/giây từ một nhịp nhanh hơn (vsync 60 Hz...). Mốc kế tiếp tính theo lịch chứ không
 * theo lần nhận trước, và nhận khung gần mốc nhất: khung đến sớm / muộn vài ms không làm rớt nhịp (33 ms thành 50 ms).
 */
export class FramePacer {
  private readonly interval: number
  /** Nửa khung 60 Hz: khung nào gần mốc hơn khung liền kề thì được nhận. */
  private readonly tolerance: number
  private next = -Infinity

  constructor(fps: number) {
    this.interval = 1000 / fps
    this.tolerance = this.interval / 4
  }

  due(now: number): boolean {
    if (now < this.next - this.tolerance) return false
    // Trễ quá một nhịp (treo, nguồn chậm): đặt lại lịch từ bây giờ, không chép dồn để bù.
    const late = now - this.next
    // Kéo nhẹ lịch về phía khung vừa nhận: nếu lịch nằm đúng giữa hai khung thì chỉ rung 0,1 ms cũng làm chọn lúc sớm lúc trễ.
    this.next = late > this.interval ? now + this.interval : this.next + this.interval + late * PHASE_PULL
    return true
  }

  reset(): void {
    this.next = -Infinity
  }
}
