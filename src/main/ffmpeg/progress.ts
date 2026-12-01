export interface FfmpegProgress {
  fps?: number
  bitrateKbps?: number
  speed?: number
  timeSec?: number
}

const num = (m: RegExpMatchArray | null): number | undefined => {
  if (!m) return undefined
  const v = parseFloat(m[1])
  return Number.isFinite(v) ? v : undefined
}

/** Phân tích dòng thống kê của ffmpeg: "frame= 120 fps= 30 ... time=00:00:04.00 bitrate= 524.3kbits/s speed=1x". */
export function parseFfmpegProgress(line: string): FfmpegProgress | null {
  if (!/\bframe=/.test(line) || !/\btime=/.test(line)) return null
  const out: FfmpegProgress = {}
  const fps = num(line.match(/\bfps=\s*([\d.]+)/))
  if (fps !== undefined) out.fps = fps
  const br = num(line.match(/\bbitrate=\s*([\d.]+)\s*kbits\/s/))
  if (br !== undefined) out.bitrateKbps = br
  const sp = num(line.match(/\bspeed=\s*([\d.]+)x/))
  if (sp !== undefined) out.speed = sp
  const t = line.match(/\btime=\s*(-?)(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/)
  if (t && !t[1]) out.timeSec = +t[2] * 3600 + +t[3] * 60 + parseFloat(t[4])
  return out
}

const FATAL = [
  /connection refused/i,
  /connection reset/i,
  /connection timed out/i,
  /broken pipe/i,
  /error opening output/i,
  /could not write header/i,
  /conversion failed/i,
  /unrecognized option/i,
  /invalid data found/i,
  /input\/output error/i,
  /cannot open connection/i,
  /failed to resolve/i,
  /name or service not known/i,
  /server returned [45]\d\d/i,
  /unable to open/i,
  /permission denied/i,
  /no such file or directory/i,
  /av_interleaved_write_frame\(\)/i
]

export function isFatalError(line: string): boolean {
  return FATAL.some((re) => re.test(line))
}

/** Thay stream key (và dạng URL-encode) bằng *** để không lộ trong log. */
export function maskSecret(text: string, key: string): string {
  const k = key.trim()
  if (!k) return text
  let out = text.split(k).join('***')
  const enc = encodeURIComponent(k)
  if (enc !== k) out = out.split(enc).join('***')
  return out
}
