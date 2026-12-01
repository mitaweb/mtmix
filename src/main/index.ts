import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FILE_SCHEME, IPC } from '@shared/ipc'
import { fromFileUrl } from '@shared/fileUrl'
import { registerOutputIpc } from './ffmpeg/ipc'
import { registerIpc } from './ipc'
import { registerRemoteInputIpc } from './sources'
import { configureOutputWindows, registerOutputWindowIpc } from './outputWindow'
import { toOutputSettings } from './outputSettings'
import { getSettings, getSettingsSync } from './settings'
import { disposeGlobalShortcuts, registerShortcutIpc } from './shortcuts'
import { registerUpdaterIpc } from './updater/service'

// App desktop: cho phép AudioContext chạy không cần cử chỉ người dùng (video có tiếng chạy qua mixer).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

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
      const res = await net.fetch(pathToFileURL(path).toString(), {
        headers: request.headers,
        bypassCustomProtocolHandlers: true
      })
      const headers = new Headers(res.headers)
      headers.set('Access-Control-Allow-Origin', '*')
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
