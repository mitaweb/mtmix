import { detectProtocol, joinQuery, maskStreamUrl, SECRET_PARAMS, splitQuery, STREAM_SCHEMES, type StreamInput } from '../../shared/remoteInputs'
import { maskSecret } from '../ffmpeg/progress'

export { detectProtocol, maskStreamUrl }

export type Validation = { ok: true } | { ok: false; error: string }

/** Giới hạn đầu ra gửi cho renderer. */
export const STREAM_MAX_W = 1920
export const STREAM_MAX_H = 1080
export const STREAM_FPS = 30

const validPort = (p: number): boolean => Number.isInteger(p) && p >= 1 && p <= 65535

export function validateStreamInput(c: StreamInput): Validation {
  const listenCapable = c.protocol === 'rtmp' || c.protocol === 'srt'
  if (c.mode === 'listen' && !listenCapable) {
    return { ok: false, error: `Giao thức ${c.protocol.toUpperCase()} chỉ hỗ trợ kết nối tới nguồn, không có chế độ chờ.` }
  }
  if (!Number.isFinite(c.latencyMs) || c.latencyMs < 0 || c.latencyMs > 60_000) {
    return { ok: false, error: 'Độ trễ phải trong khoảng 0–60000 ms.' }
  }
  if (c.protocol === 'srt' && c.passphrase && (c.passphrase.length < 10 || c.passphrase.length > 64)) {
    return { ok: false, error: 'Mật khẩu SRT phải dài 10–64 ký tự.' }
  }
  if (c.mode === 'listen') {
    if (!validPort(c.listenPort)) return { ok: false, error: 'Cổng chờ phải từ 1 đến 65535.' }
    if (c.protocol === 'rtmp') {
      if (!/^[A-Za-z0-9_-]+$/.test(c.listenApp)) return { ok: false, error: 'Tên ứng dụng RTMP chỉ gồm chữ, số, "_" và "-".' }
      if (!/^[A-Za-z0-9_.~-]+$/.test(c.streamKey)) return { ok: false, error: 'Khoá luồng RTMP bắt buộc, chỉ gồm chữ, số và _ . ~ -' }
    }
    return { ok: true }
  }
  const url = c.url.trim()
  if (!url) return { ok: false, error: 'Chưa nhập URL luồng.' }
  if (url.startsWith('-') || /[\s\u0000-\u001f]/.test(url)) {
    return { ok: false, error: 'URL không hợp lệ (chứa khoảng trắng/ký tự điều khiển hoặc bắt đầu bằng "-").' }
  }
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(url)
  const schemes = STREAM_SCHEMES[c.protocol]
  if (!m || !schemes.includes(m[1].toLowerCase())) {
    return { ok: false, error: `URL phải bắt đầu bằng ${schemes.map((s) => `${s}://`).join(' hoặc ')} (giao thức ${c.protocol.toUpperCase()}).` }
  }
  if (!m[2]) return { ok: false, error: 'URL thiếu địa chỉ máy chủ.' }
  return { ok: true }
}

/** URL đầy đủ truyền cho `-i` (đã gồm tham số SRT/UDP, hoặc URL nghe của RTMP). */
export function buildStreamInputUrl(c: StreamInput): string {
  const listen = c.mode === 'listen'
  switch (c.protocol) {
    case 'rtmp':
      return listen ? `rtmp://0.0.0.0:${c.listenPort}/${c.listenApp}/${c.streamKey}` : c.url.trim()
    case 'srt': {
      const { base, pairs } = splitQuery(listen ? `srt://0.0.0.0:${c.listenPort}` : c.url.trim())
      const own = ['mode', 'latency', ...(c.passphrase ? ['passphrase'] : [])]
      const kept = pairs.filter(([k]) => !own.includes(k.toLowerCase()))
      kept.push(['mode', listen ? 'listener' : 'caller'], ['latency', String(Math.round(c.latencyMs * 1000))])
      if (c.passphrase) kept.push(['passphrase', encodeURIComponent(c.passphrase)])
      return joinQuery(base, kept)
    }
    case 'udp': {
      const { base, pairs } = splitQuery(c.url.trim())
      const kept = pairs.filter(([k]) => !['fifo_size', 'overrun_nonfatal'].includes(k.toLowerCase()))
      kept.push(['fifo_size', '1000000'], ['overrun_nonfatal', '1'])
      return joinQuery(base, kept)
    }
    default:
      return c.url.trim()
  }
}

/**
 * Tham số ffmpeg: giải mã nguồn → H.264 baseline + AAC → fragmented MP4 trên stdout.
 * Không bao giờ dùng shell; mọi giá trị là phần tử riêng của mảng.
 */
export function buildStreamDecodeArgs(c: StreamInput): string[] {
  const args = ['-hide_banner', '-nostdin', '-nostats', '-loglevel', 'info']
  args.push('-fflags', 'nobuffer+discardcorrupt', '-flags', 'low_delay', '-probesize', '1000000', '-analyzeduration', '1000000')
  switch (c.protocol) {
    case 'rtmp':
      if (c.mode === 'listen') args.push('-listen', '1')
      else args.push('-rtmp_live', 'live')
      break
    case 'rtsp':
      args.push('-rtsp_transport', c.rtspTcp ? 'tcp' : 'udp')
      break
    case 'hls':
    case 'http':
      args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5')
      break
    default:
      break
  }
  args.push('-i', buildStreamInputUrl(c))
  args.push('-map', '0:v:0?', '-map', '0:a:0?')
  args.push(
    '-vf',
    `scale='min(${STREAM_MAX_W},iw)':'min(${STREAM_MAX_H},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${STREAM_FPS}`,
    '-pix_fmt', 'yuv420p',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
    '-profile:v', 'baseline', '-level:v', '4.0',
    '-g', String(STREAM_FPS), '-sc_threshold', '0', '-maxrate', '6M', '-bufsize', '3M',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
    '-f', 'mp4',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-frag_duration', '100000',
    '-flush_packets', '1',
    'pipe:1'
  )
  return args
}

function secretsOf(c: StreamInput): string[] {
  const s = new Set<string>()
  const add = (v: string): void => {
    if (v && v.length >= 3) s.add(v)
  }
  add(c.streamKey)
  add(c.passphrase)
  const url = c.url.trim()
  const ui = /^[a-z][a-z0-9+.-]*:\/\/[^/@:?#\s]*:([^@/?#\s]*)@/i.exec(url)
  if (ui) add(ui[1])
  const rt = /^rtmp[a-z]*:\/\/[^/]+\/(?:[^/]+\/)+([^/?#]+)/i.exec(url)
  if (rt) add(rt[1])
  for (const [k, v] of splitQuery(url).pairs) if (SECRET_PARAMS.test(k)) add(v)
  return [...s]
}

/** Che mọi bí mật của cấu hình trong một đoạn log của ffmpeg. */
export function maskStreamText(text: string, c: StreamInput): string {
  let out = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, (u) => maskStreamUrl(u))
  for (const s of secretsOf(c)) out = maskSecret(out, s)
  return out
}
