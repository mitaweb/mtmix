// Phân tích header HTTP Range cho giao thức mtmix-file (phần tử <video>/<audio> cần 206 + Content-Range mới tua được).

export interface ByteRange {
  start: number
  end: number
  contentRange: string
  length: number
}

/** null = không có / không hiểu Range (trả toàn bộ tệp); 'unsatisfiable' = 416. */
export function parseByteRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return null
  if (size <= 0) return 'unsatisfiable'
  let start: number
  let end: number
  if (m[1] === '') {
    const n = Number(m[2])
    if (n === 0) return 'unsatisfiable'
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
    if (m[2] !== '' && Number(m[2]) < start) return null
  }
  if (start >= size) return 'unsatisfiable'
  return { start, end, contentRange: `bytes ${start}-${end}/${size}`, length: end - start + 1 }
}
