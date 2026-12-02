import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import { fromFileUrl } from '@shared/fileUrl'
import { parseByteRange } from '@shared/byteRange'

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo', '.ogv': 'video/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.opus': 'audio/ogg',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.avif': 'image/avif'
}

const CORS = { 'Access-Control-Allow-Origin': '*' }

/**
 * Handler của giao thức mtmix-file://: đọc tệp cục bộ theo luồng, hỗ trợ Range (206 + Content-Range) để <video> tua được.
 * Không dùng net.fetch(file://): nó không trả 206 và thân phản hồi không bị huỷ khi Chromium bỏ yêu cầu
 * (loop / seek sinh rất nhiều `bytes=N-` mở đến cuối tệp) nên bộ nhớ tiến trình chính phình dần.
 * Ở đây thân là luồng đọc theo nhu cầu (backpressure) và được đóng ngay khi Chromium huỷ.
 * Không cắt Range mở thành đoạn ngắn: tệp mp4 có moov ở cuối sẽ không mở được (DEMUXER_ERROR_COULD_NOT_OPEN).
 */
export async function handleFileRequest(request: Request): Promise<Response> {
  const path = fromFileUrl(request.url)
  if (!path) return new Response('Bad request', { status: 400 })
  let size: number
  try {
    const st = await stat(path)
    if (!st.isFile()) return new Response('Not found', { status: 404, headers: CORS })
    size = st.size
  } catch {
    return new Response('Not found', { status: 404, headers: CORS })
  }
  const range = parseByteRange(request.headers.get('range'), size)
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { ...CORS, 'Content-Range': `bytes */${size}` } })
  }
  const headers = new Headers(CORS)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Content-Type', MIME[extname(path).toLowerCase()] ?? 'application/octet-stream')
  const start = range ? range.start : 0
  const length = range ? range.length : size
  headers.set('Content-Length', String(length))
  if (range) headers.set('Content-Range', range.contentRange)
  const status = range ? 206 : 200
  if (request.method === 'HEAD' || length === 0) return new Response(null, { status, headers })

  const stream = createReadStream(path, { start, end: start + length - 1, highWaterMark: 256 * 1024 })
  // Chromium huỷ yêu cầu (seek / đổi nguồn / đóng element): đóng ngay file handle, không đọc thêm.
  request.signal.addEventListener('abort', () => stream.destroy(), { once: true })
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, { status, headers })
}
