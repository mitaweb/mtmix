import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'

export const FFMPEG_NOT_FOUND_MESSAGE =
  'Không tìm thấy ffmpeg. Hãy cài ffmpeg (https://ffmpeg.org/download.html), thêm vào PATH, hoặc chọn đường dẫn ffmpeg.exe trong Cài đặt.'

export interface LocateDeps {
  exists?: (p: string) => boolean
  where?: () => Promise<string[]>
}

const defaultWhere = (): Promise<string[]> =>
  new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve([])
      resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    })
  })

/** Ưu tiên đường dẫn người dùng đặt, sau đó PATH. Ném Error tiếng Việt nếu không có. */
export async function locateFfmpeg(userPath?: string, deps: LocateDeps = {}): Promise<string> {
  const exists = deps.exists ?? existsSync
  const where = deps.where ?? defaultWhere
  const custom = userPath?.trim()
  if (custom) {
    if (exists(custom)) return custom
    throw new Error(`Không tìm thấy ffmpeg tại "${custom}". Kiểm tra lại đường dẫn trong Cài đặt.`)
  }
  const found = await where()
  if (found.length > 0) return found[0]
  throw new Error(FFMPEG_NOT_FOUND_MESSAGE)
}
