import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const FFMPEG_NOT_FOUND_MESSAGE =
  'Không tìm thấy ffmpeg. Bản MTMix này thiếu ffmpeg đi kèm: hãy giải nén lại đầy đủ thư mục phần mềm, hoặc chọn đường dẫn ffmpeg.exe trong Cài đặt.'

export interface LocateDeps {
  exists?: (p: string) => boolean
  where?: () => Promise<string[]>
  /** Đường dẫn ffmpeg đóng gói kèm app (resources/ffmpeg/ffmpeg.exe). */
  bundled?: string | null
}

const defaultWhere = (): Promise<string[]> =>
  new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve([])
      resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    })
  })

/** ffmpeg đóng gói trong thư mục resources của app (chỉ có ở bản đã build). */
export function bundledFfmpegPath(): string | null {
  const res = (process as { resourcesPath?: string }).resourcesPath
  if (!res) return null
  return join(res, 'ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
}

/**
 * Thứ tự: đường dẫn người dùng đặt (nếu file tồn tại) → ffmpeg đi kèm app → PATH.
 * Đường dẫn người dùng sai không làm hỏng ghi/stream: rơi về bản đi kèm. Ném Error tiếng Việt nếu không có.
 */
export async function locateFfmpeg(userPath?: string, deps: LocateDeps = {}): Promise<string> {
  const exists = deps.exists ?? existsSync
  const where = deps.where ?? defaultWhere
  const bundled = deps.bundled !== undefined ? deps.bundled : bundledFfmpegPath()
  const custom = userPath?.trim()
  if (custom && exists(custom)) return custom
  if (bundled && exists(bundled)) return bundled
  const found = await where()
  if (found.length > 0) return found[0]
  throw new Error(FFMPEG_NOT_FOUND_MESSAGE)
}
