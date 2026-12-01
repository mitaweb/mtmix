/** Phần thuần cho thẻ âm thanh: đỉnh waveform và thang đo mức (không DOM, không WebAudio). */

/** dBFS -> 0..1 cho thanh mức (floor mặc định -60 dB). */
export function meterFraction(db: number, floorDb = -60): number {
  if (!Number.isFinite(db) || db <= floorDb) return 0
  if (db >= 0) return 1
  return (db - floorDb) / -floorDb
}

/** Biên độ |max| của từng khoảng: dùng để vẽ waveform tĩnh và làm "mức" theo thời gian. */
export function computePeaks(samples: Float32Array, buckets: number): Float32Array {
  const n = Math.max(1, Math.floor(buckets))
  const peaks = new Float32Array(n)
  if (samples.length === 0) return peaks
  const per = samples.length / n
  for (let b = 0; b < n; b++) {
    const from = Math.floor(b * per)
    const to = Math.min(samples.length, Math.max(from + 1, Math.floor((b + 1) * per)))
    let m = 0
    for (let i = from; i < to; i++) {
      const a = Math.abs(samples[i])
      if (a > m) m = a
    }
    peaks[b] = m
  }
  return peaks
}

/** Biên độ (0..1) tại thời điểm t, lấy max của khoảng chứa t và hai khoảng kề. */
export function peakAt(peaks: ArrayLike<number>, tMs: number, durationMs: number): number {
  const n = peaks.length
  if (n === 0 || !(durationMs > 0)) return 0
  const i = Math.min(n - 1, Math.max(0, Math.floor((tMs / durationMs) * n)))
  let m = 0
  for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) m = Math.max(m, peaks[k])
  return m
}

/** Hạ dần thanh mức (VU ballistic): lên ngay, xuống theo `fallPerSec`. */
export function smoothLevel(prev: number, next: number, dtMs: number, fallPerSec = 1.5): number {
  if (next >= prev) return next
  return Math.max(next, prev - (fallPerSec * Math.max(0, dtMs)) / 1000)
}
