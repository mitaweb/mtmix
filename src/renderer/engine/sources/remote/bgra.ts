/**
 * Khung `paint` của Electron là BGRA (premultiplied); ImageData cần RGBA (không premultiplied).
 * Đổi tại chỗ trên bộ đệm nhận từ IPC để không phải cấp phát thêm 8 MB mỗi khung 1080p.
 */
export function bgraToRgbaInPlace(px: Uint8ClampedArray, unpremultiply = false): void {
  for (let i = 0; i + 3 < px.length; i += 4) {
    const b = px[i]
    const r = px[i + 2]
    const a = px[i + 3]
    if (unpremultiply && a < 255) {
      if (a === 0) {
        px[i] = px[i + 1] = px[i + 2] = 0
        continue
      }
      const k = 255 / a
      px[i] = r * k
      px[i + 1] = px[i + 1] * k
      px[i + 2] = b * k
    } else {
      px[i] = r
      px[i + 2] = b
    }
  }
}
