import { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, screen } from 'electron'
import { constants as osConstants, getPriority, setPriority } from 'node:os'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FILE_SCHEME, IPC } from '@shared/ipc'
import { parseByteRange } from '@shared/byteRange'
import { fromFileUrl } from '@shared/fileUrl'
import { registerOutputIpc } from './ffmpeg/ipc'
import { registerIpc } from './ipc'
import { createLiveGuard } from './liveGuard'
import { registerRemoteInputIpc } from './sources'
import { configureOutputWindows, listDisplays, registerOutputWindowIpc } from './outputWindow'
import { watchDisplays } from './displayWatcher'
import { toOutputSettings } from './outputSettings'
import { getSettings, getSettingsSync } from './settings'
import { disposeGlobalShortcuts, registerShortcutIpc } from './shortcuts'
import { registerUpdaterIpc } from './updater/service'

// App desktop: cho phép AudioContext chạy không cần cử chỉ người dùng (video có tiếng chạy qua mixer).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// Live: cửa sổ bị che / thu nhỏ vẫn phải giữ nhịp vẽ, giải mã video và hẹn giờ. Windows 11 che cửa sổ (occlusion)
// sẽ tạm dừng compositor; các cờ dưới đây tắt việc "hạ ưu tiên nền" đó. (GPU raster / zero-copy đã bật mặc định nên không thêm cờ GPU.)
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

let mainWindow: BrowserWindow | null = null
let allowClose = false
let projectDirty = false
let disposeRemote: () => Promise<void> = async () => undefined

// Phải đăng ký trước app.ready: scheme đọc file cục bộ cho <video>/<img>
// (hỗ trợ Range, CORS để canvas không bị "tainted" khi captureStream ở phase 2).
protocol.registerSchemesAsPrivileged([
  {
    scheme: FILE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true }
  }
])

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#0B0D12',
    title: 'MTMix',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false // compositor phải chạy đủ 30fps kể cả khi cửa sổ bị che
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  // Báo renderer khi cửa sổ thu nhỏ / hiện lại để nó bỏ vẽ phần giao diện (Preview, thumbnail); Program vẫn chạy.
  const notifyVisible = (): void => {
    const w = mainWindow
    if (w && !w.isDestroyed()) w.webContents.send(IPC.appWindowVisible, w.isVisible() && !w.isMinimized())
  }
  mainWindow.on('minimize', notifyVisible)
  mainWindow.on('restore', notifyVisible)
  mainWindow.on('show', notifyVisible)
  mainWindow.on('hide', notifyVisible)
  // Đóng cửa sổ khi dự án chưa lưu: hỏi Lưu / Không lưu / Huỷ (beforeunload trong Electron chỉ chặn im lặng).
  allowClose = false
  projectDirty = false
  const win = mainWindow
  win.on('close', (e) => {
    if (allowClose || !projectDirty) return
    e.preventDefault()
    void dialog
      .showMessageBox(win, {
        type: 'question',
        title: 'MTMix',
        message: 'Dự án có thay đổi chưa lưu.',
        detail: 'Bạn có muốn lưu trước khi thoát không?',
        buttons: ['Lưu', 'Không lưu', 'Huỷ'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      })
      .then(({ response }) => {
        if (win.isDestroyed()) return
        if (response === 0) win.webContents.send(IPC.appSaveThenClose)
        else if (response === 1) {
          allowClose = true
          win.close()
        }
      })
  })
  // Cửa sổ chính đóng là thoát hẳn: cửa sổ trình duyệt ẩn (input web) và ffmpeg không được giữ app chạy ngầm.
  win.on('closed', () => {
    mainWindow = null
    app.quit()
  })
  // Chỉ cho phép cửa sổ Program output (frameName mtmix-output); link http(s) mở bằng trình duyệt ngoài.
  configureOutputWindows(mainWindow)

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  await getSettings() // nạp cache để getSettingsSync dùng được
  protocol.handle(FILE_SCHEME, async (request) => {
    const path = fromFileUrl(request.url)
    if (!path) return new Response('Bad request', { status: 400 })
    try {
      // Phần tử media chỉ tua được khi nhận 206 + Content-Range (net.fetch(file://) trả 200 dù có Range).
      const size = (await stat(path)).size
      const range = parseByteRange(request.headers.get('range'), size)
      if (range === 'unsatisfiable') {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}`, 'Access-Control-Allow-Origin': '*' } })
      }
      const res = await net.fetch(pathToFileURL(path).toString(), {
        headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined,
        bypassCustomProtocolHandlers: true
      })
      const headers = new Headers(res.headers)
      headers.set('Access-Control-Allow-Origin', '*')
      headers.set('Accept-Ranges', 'bytes')
      if (range) {
        headers.set('Content-Range', range.contentRange)
        headers.set('Content-Length', String(range.length))
        return new Response(res.body, { status: 206, statusText: 'Partial Content', headers })
      }
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  registerIpc(() => mainWindow)
  ipcMain.on(IPC.appSetDirty, (_e, dirty: unknown) => {
    projectDirty = dirty === true
  })
  ipcMain.on(IPC.appCloseNow, () => {
    allowClose = true
    mainWindow?.close()
  })
  const liveGuard = createLiveGuard({
    startBlocker: () => powerSaveBlocker.start('prevent-display-sleep'),
    stopBlocker: (id) => powerSaveBlocker.stop(id),
    getPids: () => [process.pid, ...app.getAppMetrics().map((m) => m.pid)],
    getPriority,
    setPriority,
    above: osConstants.priority.PRIORITY_ABOVE_NORMAL
  })
  ipcMain.on(IPC.appSetLive, (_e, active: unknown) => liveGuard.set(active === true))
  registerOutputWindowIpc(ipcMain)
  registerOutputIpc(ipcMain, () => mainWindow, () => toOutputSettings(getSettingsSync(), app.getPath('videos')))
  disposeRemote = registerRemoteInputIpc({ getWindow: () => mainWindow, getFfmpegPath: () => getSettingsSync().ffmpegPath })
  registerShortcutIpc(() => mainWindow)
  registerUpdaterIpc({
    getWindow: () => mainWindow,
    // Bước cài chạy ngoài app: thoát hẳn, không hỏi lưu lại (renderer đã xử lý trước khi gọi).
    quit: () => {
      allowClose = true
      app.quit()
    },
    autoCheck: () => getSettingsSync().autoCheckUpdates
  })
  // Cắm / rút / đổi màn hình: báo renderer (đã debounce) để tự xuất Output ra màn hình 2.
  watchDisplays(screen, () => {
    const w = mainWindow
    if (w && !w.isDestroyed()) w.webContents.send(IPC.displaysChanged, listDisplays())
  })
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Chờ (tối đa 8 giây) ffmpeg/PowerPoint dọn dẹp xong rồi mới thoát: để PowerPoint ta đã mở được đóng gọn gàng.
let remoteDisposed = false
app.on('before-quit', (e) => {
  if (remoteDisposed) return
  remoteDisposed = true
  e.preventDefault()
  void Promise.race([disposeRemote().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 8000))]).finally(() => app.quit())
})

app.on('will-quit', disposeGlobalShortcuts)

app.on('window-all-closed', () => {
  app.quit()
})
