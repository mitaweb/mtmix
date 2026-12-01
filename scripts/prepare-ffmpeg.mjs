// Copies the local ffmpeg build into vendor/ffmpeg so electron-builder ships it inside the app
// (resources/ffmpeg/ffmpeg.exe). Source: $FFMPEG_PATH, otherwise the first ffmpeg on PATH.
// vendor/ is gitignored: the binary is large and GPL-licensed, so it is bundled at build time only.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
let src = process.env.FFMPEG_PATH
if (!src) {
  try {
    src = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean)
  } catch {
    src = undefined
  }
}
if (!src || !existsSync(src)) {
  console.error('prepare-ffmpeg: không tìm thấy ffmpeg. Đặt biến FFMPEG_PATH hoặc thêm ffmpeg vào PATH rồi build lại.')
  process.exit(1)
}

const outDir = resolve('vendor', 'ffmpeg')
mkdirSync(outDir, { recursive: true })
const dest = join(outDir, exe)
if (!existsSync(dest) || statSync(dest).size !== statSync(src).size || statSync(dest).mtimeMs < statSync(src).mtimeMs) {
  copyFileSync(src, dest)
}
// Ship the ffmpeg build's licence next to the binary (GPL/LGPL obligations).
for (const name of ['LICENSE', 'LICENSE.txt', 'README.txt']) {
  const candidate = join(dirname(dirname(src)), name)
  if (existsSync(candidate)) copyFileSync(candidate, join(outDir, `FFMPEG-${name}`))
}
console.log(`prepare-ffmpeg: ${src} -> ${dest}`)
