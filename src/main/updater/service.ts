import { app, BrowserWindow, ipcMain } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, promises as fs, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { IPC } from '@shared/ipc'
import {
  detectInstallKind,
  evaluateRelease,
  githubFailure,
  parseLatestYml,
  updateErrorMessage,
  type GithubRelease,
  type InstallKind,
  type UpdateErrorCode,
  type UpdateInfo,
  type UpdaterInfo,
  type UpdateState
} from '@shared/update'
import { buildDetachedLaunch, buildInstallerLaunchArgs, buildSwapArgs, INSTALLER_SCRIPT, lastUpdateResult, SWAP_SCRIPT } from './install'

const DEFAULT_API = 'https://api.github.com'
const DEFAULT_REPO = 'mitaweb/mtmix'
const USER_AGENT = 'MTMix-Updater'
const REQUEST_TIMEOUT_MS = 15_000
const IDLE_TIMEOUT_MS = 30_000
const AUTO_CHECK_DELAY_MS = 10_000
const EXE_NAME = 'MTMix.exe'

class UpdateError extends Error {
  constructor(
    readonly code: UpdateErrorCode,
    readonly extra: { retryAfterMin?: number; detail?: string } = {}
  ) {
    super(updateErrorMessage(code, extra))
  }
}

const apiBase = (): string => (process.env['MTMIX_UPDATE_API'] || DEFAULT_API).replace(/\/+$/, '')
const repo = (): string => process.env['MTMIX_UPDATE_REPO'] || DEFAULT_REPO
/** Chỉ khi cố ý trỏ sang máy chủ thử nghiệm mới cho tải từ host không phải GitHub. */
const allowAnyHost = (): boolean => Boolean(process.env['MTMIX_UPDATE_API'])

const workDir = (): string => join(app.getPath('temp'), 'mtmix-update')
const logPath = (): string => join(workDir(), 'update.log')
const appDir = (): string => dirname(process.execPath)

let kind: InstallKind | null = null
function installKind(): InstallKind {
  kind ??= detectInstallKind({ isPackaged: app.isPackaged, exeDir: appDir(), exists: existsSync })
  return kind
}

let state: UpdateState = { phase: 'idle' }
let busy = false
let abort: AbortController | null = null
let stagedFile: string | null = null // installer .exe hoặc thư mục đã giải nén
let getWin: () => BrowserWindow | null = () => null
let quitForUpdate: () => void = () => app.quit()

function setState(next: UpdateState): void {
  state = next
  const w = getWin()
  if (w && !w.isDestroyed()) w.webContents.send(IPC.updaterState, next)
}

function failState(e: unknown, info?: UpdateInfo): UpdateState {
  if (e instanceof UpdateError) return { phase: 'error', code: e.code, message: e.message, info }
  const detail = e instanceof Error ? e.message : String(e)
  return { phase: 'error', code: 'unknown', message: updateErrorMessage('unknown', { detail }), info }
}

/**
 * Xoá thư mục (kể cả chứa app.asar): Electron coi *.asar là kho lưu trữ nên rm thường báo lỗi.
 * Đồng bộ để tạm tắt hỗ trợ asar không ảnh hưởng tác vụ fs khác đang chạy.
 */
function rmTree(path: string): void {
  const p = process as NodeJS.Process & { noAsar?: boolean }
  const prev = p.noAsar
  p.noAsar = true
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
  } catch {
    /* bỏ qua: lần khởi động sau sẽ dọn tiếp */
  } finally {
    p.noAsar = prev
  }
}

// ---------- Kiểm tra ----------

async function fetchLatest(): Promise<GithubRelease> {
  let res: Response
  try {
    res = await fetch(`${apiBase()}/repos/${repo()}/releases/latest`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch {
    throw new UpdateError('offline')
  }
  if (!res.ok) {
    const headers: Record<string, string> = {}
    res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v))
    const f = githubFailure({ status: res.status, headers, now: Date.now() })
    throw new UpdateError(f.code, { retryAfterMin: f.retryAfterMin, detail: String(res.status) })
  }
  try {
    return (await res.json()) as GithubRelease
  } catch {
    throw new UpdateError('http', { detail: 'JSON' })
  }
}

async function check(quiet: boolean): Promise<UpdateState> {
  if (busy || ['downloading', 'preparing', 'ready'].includes(state.phase)) return state
  // Đang giữ thông báo lỗi chưa xem (ví dụ lần cập nhật trước đã khôi phục): không để kiểm tra yên lặng ghi đè.
  if (quiet && state.phase === 'error') return state
  busy = true
  const before = state
  if (!quiet) setState({ phase: 'checking' })
  try {
    const release = await fetchLatest()
    const r = evaluateRelease(release, { currentVersion: app.getVersion(), kind: installKind(), allowAnyHost: allowAnyHost() })
    if (r.status === 'uptodate') setState({ phase: 'uptodate', checkedAt: Date.now() })
    else if (r.status === 'available') setState({ phase: 'available', info: r.info })
    else throw new UpdateError(r.code)
  } catch (e) {
    // Kiểm tra yên lặng lúc mở app: lỗi mạng / giới hạn không làm phiền người dùng.
    if (quiet) {
      state = before
    } else setState(failState(e))
  } finally {
    busy = false
  }
  return state
}

// ---------- Tải + chuẩn bị ----------

async function ensureWritable(dir: string): Promise<void> {
  const probe = join(dir, `.mtmix-write-test-${process.pid}`)
  try {
    await fs.writeFile(probe, 'x')
    await fs.unlink(probe)
  } catch {
    throw new UpdateError('not-writable')
  }
}

async function downloadFile(url: string, dest: string, expected: number, onProgress: (received: number, total: number) => void): Promise<string> {
  const ctl = abort as AbortController
  let res: Response
  try {
    res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/octet-stream' }, signal: ctl.signal })
  } catch {
    throw new UpdateError(ctl.signal.aborted ? 'cancelled' : 'offline')
  }
  if (!res.ok || !res.body) {
    const headers: Record<string, string> = {}
    res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v))
    throw new UpdateError(githubFailure({ status: res.status, headers, now: Date.now() }).code, { detail: String(res.status) })
  }
  const total = expected > 0 ? expected : Number(res.headers.get('content-length')) || 0
  const hash = createHash('sha512')
  let received = 0
  let idle: NodeJS.Timeout | undefined
  const kick = (): void => {
    clearTimeout(idle)
    idle = setTimeout(() => ctl.abort(new Error('idle')), IDLE_TIMEOUT_MS)
  }
  kick()
  const tap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      received += chunk.length
      hash.update(chunk)
      kick()
      onProgress(received, total)
      cb(null, chunk)
    }
  })
  try {
    await pipeline(Readable.fromWeb(res.body as never), tap, createWriteStream(dest), { signal: ctl.signal })
  } catch {
    throw new UpdateError(ctl.signal.reason instanceof Error && ctl.signal.reason.message === 'idle' ? 'offline' : ctl.signal.aborted ? 'cancelled' : 'offline')
  } finally {
    clearTimeout(idle)
  }
  if (total > 0 && received !== total) throw new UpdateError('size')
  return hash.digest('base64')
}

async function verifyInstallerChecksum(info: UpdateInfo, digest: string): Promise<void> {
  if (!info.checksumUrl) return
  let text: string
  try {
    const res = await fetch(info.checksumUrl, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!res.ok) return // không có latest.yml thì bỏ qua (chỉ kiểm tra dung lượng)
    text = await res.text()
  } catch {
    return
  }
  const entry = parseLatestYml(text, info.assetName)
  if (entry && entry.sha512 !== digest) throw new UpdateError('checksum')
}

function run(cmd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, env: env ?? process.env })
    let stderr = ''
    p.stderr?.on('data', (d: Buffer) => (stderr = (stderr + d.toString()).slice(-600)))
    p.on('error', reject)
    p.on('close', (code) => resolve({ code: code ?? -1, stderr }))
  })
}

/** Giải nén bằng tar.exe (có sẵn từ Windows 10, nhanh, báo lỗi nếu zip hỏng); dự phòng Expand-Archive. */
async function extractZip(zip: string, dest: string): Promise<void> {
  const sys = process.env['SystemRoot'] || 'C:\\Windows'
  rmTree(dest)
  await fs.mkdir(dest, { recursive: true })
  let r: { code: number; stderr: string }
  const tar = join(sys, 'System32', 'tar.exe')
  if (existsSync(tar)) {
    r = await run(tar, ['-xf', zip, '-C', dest])
  } else {
    r = await run(
      join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', 'Expand-Archive -LiteralPath $env:MTMIX_ZIP -DestinationPath $env:MTMIX_DEST -Force'],
      { ...process.env, MTMIX_ZIP: zip, MTMIX_DEST: dest }
    )
  }
  if (r.code !== 0) throw new UpdateError('extract', { detail: r.stderr.trim().split(/\r?\n/).pop() || `mã ${r.code}` })
  if (!existsSync(join(dest, EXE_NAME))) throw new UpdateError('extract', { detail: `thiếu ${EXE_NAME}` })
}

async function download(): Promise<UpdateState> {
  const info = state.phase === 'available' || (state.phase === 'error' && state.info) ? (state as { info: UpdateInfo }).info : null
  if (!info || busy) return state
  busy = true
  abort = new AbortController()
  let lastPush = 0
  try {
    const k = installKind()
    if (k === 'dev') throw new UpdateError('dev-build')
    if (k === 'portable') await ensureWritable(appDir())
    rmTree(workDir())
    await fs.mkdir(workDir(), { recursive: true })
    setState({ phase: 'downloading', info, received: 0, total: info.size })
    const file = join(workDir(), info.assetName)
    const digest = await downloadFile(info.downloadUrl, file, info.size, (received, total) => {
      const now = Date.now()
      if (now - lastPush < 100 && received !== total) return
      lastPush = now
      setState({ phase: 'downloading', info, received, total })
    })
    if (k === 'installer') {
      await verifyInstallerChecksum(info, digest)
      stagedFile = file
    } else {
      setState({ phase: 'preparing', info })
      const staging = join(workDir(), 'staging')
      await extractZip(file, staging)
      await fs.rm(file, { force: true })
      stagedFile = staging
    }
    setState({ phase: 'ready', info })
  } catch (e) {
    stagedFile = null
    rmTree(workDir())
    setState(e instanceof UpdateError && e.code === 'cancelled' ? { phase: 'available', info } : failState(e, info))
  } finally {
    busy = false
    abort = null
  }
  return state
}

// ---------- Cài đặt (sau khi người dùng bấm "Khởi động lại") ----------

async function startDetached(args: string[]): Promise<void> {
  const ps = join(process.env['SystemRoot'] || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const launch = buildDetachedLaunch(ps, args)
  if (!launch.ok) throw new Error(`đường dẫn chứa ký tự không hỗ trợ: ${launch.bad}`)
  return new Promise((resolve, reject) => {
    const p = spawn(launch.file, launch.args, { detached: true, stdio: 'ignore', windowsHide: true })
    p.once('error', reject)
    p.once('spawn', () => {
      p.unref()
      resolve()
    })
  })
}

async function install(): Promise<{ ok: boolean; error?: string }> {
  if (state.phase !== 'ready' || !stagedFile) return { ok: false, error: 'Chưa có bản cập nhật nào sẵn sàng.' }
  try {
    const script = join(workDir(), 'apply-update.ps1')
    const bom = '\uFEFF'
    if (installKind() === 'installer') {
      await fs.writeFile(script, bom + INSTALLER_SCRIPT, 'utf8')
      await startDetached(
        buildInstallerLaunchArgs({ scriptPath: script, pid: process.pid, installer: stagedFile, appDir: appDir(), logPath: logPath() })
      )
    } else {
      await fs.writeFile(script, bom + SWAP_SCRIPT, 'utf8')
      await startDetached(
        buildSwapArgs({
          scriptPath: script,
          pid: process.pid,
          appDir: appDir(),
          staging: stagedFile,
          backup: join(workDir(), 'backup'),
          exeName: EXE_NAME,
          relaunchArgs: process.argv.slice(1),
          logPath: logPath()
        })
      )
    }
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e)
    const msg = updateErrorMessage('launch', { detail })
    setState({ phase: 'error', code: 'launch', message: msg, info: (state as { info?: UpdateInfo }).info })
    return { ok: false, error: msg }
  }
  quitForUpdate()
  return { ok: true }
}

// ---------- Khởi động ----------

/** Dọn thư mục tạm của lần cập nhật trước; nếu script đã khôi phục bản cũ thì báo cho người dùng. */
async function cleanupLeftovers(): Promise<void> {
  if (busy || state.phase === 'ready') return
  try {
    const result = lastUpdateResult(await fs.readFile(logPath(), 'utf8').catch(() => ''))
    if (result === 'rolled-back' && state.phase === 'idle') {
      setState({
        phase: 'error',
        code: 'launch',
        message: 'Lần cập nhật trước không hoàn tất; MTMix đã khôi phục bản cũ. Bạn có thể thử lại hoặc tải bản mới thủ công.'
      })
    }
  } catch {
    /* bỏ qua */
  }
  rmTree(workDir())
}

export function registerUpdaterIpc(o: { getWindow: () => BrowserWindow | null; quit: () => void; autoCheck: () => boolean }): void {
  getWin = o.getWindow
  quitForUpdate = o.quit
  ipcMain.handle(IPC.updaterInfo, (): UpdaterInfo => ({ currentVersion: app.getVersion(), installKind: installKind(), state }))
  ipcMain.handle(IPC.updaterCheck, () => check(false))
  ipcMain.handle(IPC.updaterDownload, () => download())
  ipcMain.on(IPC.updaterCancel, () => abort?.abort())
  ipcMain.handle(IPC.updaterInstall, () => install())

  setTimeout(() => void cleanupLeftovers(), 4000).unref()
  setTimeout(() => {
    if (o.autoCheck() && installKind() !== 'dev') void check(true)
  }, AUTO_CHECK_DELAY_MS).unref()
}
