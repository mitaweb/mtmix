import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PptExportResult } from '../../shared/remoteInputs'

export const NO_POWERPOINT_MESSAGE =
  'Máy này chưa cài Microsoft PowerPoint nên không xuất được slide. Hãy xuất bài thuyết trình thành ảnh (Tệp > Xuất > Thay đổi loại tệp > PNG) rồi thêm các ảnh bằng input "Hình ảnh".'

export const PPT_EXTENSIONS = ['.pptx', '.ppt', '.pptm', '.ppsx', '.pps']

/** Khoá cache theo đường dẫn + mtime + kích thước: sửa file sẽ tự xuất lại. */
export function pptCacheKey(path: string, mtimeMs: number, size: number): string {
  return createHash('sha1').update(`${path.toLowerCase()}|${Math.floor(mtimeMs)}|${size}`).digest('hex').slice(0, 16)
}

/** Lọc và sắp các file PNG slide theo số thứ tự (Slide1.PNG, Slide2.PNG, ..., Slide10.PNG). */
export function sortSlideFiles(names: string[]): string[] {
  const num = (n: string): number => {
    const m = /(\d+)\.png$/i.exec(n)
    return m ? parseInt(m[1], 10) : Number.NaN
  }
  return names.filter((n) => !Number.isNaN(num(n))).sort((a, b) => num(a) - num(b))
}

export interface PptOutput {
  ok: boolean
  count?: number
  error?: string
}

/** Script PowerShell nhận Path/OutDir qua tham số (không nội suy chuỗi → không bị injection). */
export function buildPptScript(): string {
  return `param(
  [Parameter(Mandatory = $true)][string]$Path,
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
$wasRunning = [bool](Get-Process -Name POWERPNT -ErrorAction SilentlyContinue)
$app = $null
$pres = $null
try {
  $app = New-Object -ComObject PowerPoint.Application
  # Open(FileName, ReadOnly = msoTrue, Untitled = msoFalse, WithWindow = msoFalse)
  $pres = $app.Presentations.Open($Path, -1, 0, 0)
  $count = $pres.Slides.Count
  $pres.Export($OutDir, "PNG", 1920, 1080)
  Write-Output ('{"ok":true,"count":' + $count + '}')
} catch {
  $msg = ($_.Exception.Message -replace '[\\r\\n"\\\\]+', ' ')
  Write-Output ('{"ok":false,"error":"' + $msg + '"}')
  exit 1
} finally {
  if ($pres) { try { $pres.Close() } catch {} }
  # Chỉ thoát PowerPoint nếu chính ta đã khởi động nó (không đóng phiên đang mở của người dùng).
  if ($app -and -not $wasRunning) { try { $app.Quit() } catch {} }
}
`
}

export function parsePptOutput(stdout: string): PptOutput {
  const line = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .pop()
  if (!line) return { ok: false, error: 'PowerPoint không trả kết quả.' }
  try {
    const j = JSON.parse(line) as PptOutput
    return j.ok ? { ok: true, count: j.count } : { ok: false, error: j.error }
  } catch {
    return { ok: false, error: 'Kết quả từ PowerPoint không đọc được.' }
  }
}

export function mapPptError(text: string): string {
  if (/80040154|Class not registered|Retrieving the COM class factory|không tìm thấy lớp/i.test(text)) return NO_POWERPOINT_MESSAGE
  if (/password/i.test(text)) return 'Tệp PowerPoint được bảo vệ bằng mật khẩu. Hãy bỏ mật khẩu rồi thử lại.'
  return `Không xuất được slide từ PowerPoint: ${text.trim() || 'lỗi không rõ'}`
}

export type RunPowerShell = (scriptPath: string, path: string, outDir: string) => Promise<{ stdout: string; stderr: string; code: number }>

const defaultRun: RunPowerShell = (scriptPath, path, outDir) =>
  new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Path', path, '-OutDir', outDir],
      { windowsHide: true, timeout: 180_000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => resolve({ stdout, stderr, code: err ? 1 : 0 })
    )
  })

const inflight = new Map<string, Promise<PptExportResult>>()

/** Xuất slide ra PNG trong cacheRoot/<key>/. Dùng lại cache nếu file chưa đổi. */
export function exportSlides(path: string, cacheRoot: string, run: RunPowerShell = defaultRun): Promise<PptExportResult> {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, slides: [], error: 'Nhập PowerPoint chỉ hỗ trợ trên Windows có cài Microsoft PowerPoint. Hãy xuất slide thành ảnh và dùng input "Hình ảnh".' })
  }
  const ext = path.slice(path.lastIndexOf('.')).toLowerCase()
  if (!PPT_EXTENSIONS.includes(ext) || !existsSync(path)) {
    return Promise.resolve({ ok: false, slides: [], error: 'Không tìm thấy tệp PowerPoint (.pptx).' })
  }
  const st = statSync(path)
  const key = pptCacheKey(path, st.mtimeMs, st.size)
  const existing = inflight.get(key)
  if (existing) return existing
  const task = (async (): Promise<PptExportResult> => {
    const outDir = join(cacheRoot, key)
    const done = join(outDir, '.done')
    const list = (): string[] => sortSlideFiles(readdirSync(outDir)).map((n) => join(outDir, n))
    if (existsSync(done)) {
      const cached = list()
      if (cached.length > 0) return { ok: true, slides: cached }
    }
    mkdirSync(outDir, { recursive: true })
    const script = join(cacheRoot, 'export-slides.ps1')
    // BOM để Windows PowerShell 5.1 đọc đúng UTF-8 (script có chú thích tiếng Việt).
    writeFileSync(script, '﻿' + buildPptScript(), 'utf8')
    const r = await run(script, path, outDir)
    const parsed = parsePptOutput(r.stdout)
    if (!parsed.ok) return { ok: false, slides: [], error: mapPptError(parsed.error ?? r.stderr) }
    const slides = list()
    if (slides.length === 0) return { ok: false, slides: [], error: 'PowerPoint không xuất được slide nào.' }
    writeFileSync(done, String(slides.length))
    return { ok: true, slides }
  })().catch((e: Error) => ({ ok: false, slides: [], error: mapPptError(e.message) }))
  inflight.set(key, task)
  void task.finally(() => inflight.delete(key))
  return task
}
