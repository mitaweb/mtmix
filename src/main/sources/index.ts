import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { REMOTE_IPC, type BrowserInput, type PptExportResult, type StreamInput } from '../../shared/remoteInputs'
import { BrowserHost } from './browserHost'
import { exportSlides, PPT_EXTENSIONS } from './pptExport'
import { StreamHost } from './streamHost'

export interface RemoteInputDeps {
  getWindow: () => BrowserWindow | null
  /** AppSettings.ffmpegPath (rỗng = PATH). */
  getFfmpegPath: () => string | undefined
  /** Thư mục cache ảnh slide. Mặc định userData/ppt-cache. */
  pptCacheDir?: string
}

/**
 * Đăng ký IPC cho input Luồng mạng / Trình duyệt web / PowerPoint.
 * Trả về hàm dọn dẹp: gọi khi thoát app (app.on('before-quit')) để diệt ffmpeg và đóng cửa sổ offscreen.
 */
export function registerRemoteInputIpc(deps: RemoteInputDeps): () => Promise<void> {
  const sendToWindow = (channel: string, payload: unknown): void => {
    const win = deps.getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }
  const streams = new StreamHost({ send: sendToWindow, getFfmpegPath: deps.getFfmpegPath })
  const browsers = new BrowserHost()
  const cacheDir = deps.pptCacheDir ?? join(app.getPath('userData'), 'ppt-cache')

  ipcMain.handle(REMOTE_IPC.streamStart, (_e, config: StreamInput) => streams.start(config))
  ipcMain.handle(REMOTE_IPC.streamStop, (_e, id: string) => streams.stop(String(id)))

  ipcMain.handle(REMOTE_IPC.browserStart, (e, config: BrowserInput) => browsers.start(config, e.sender))
  ipcMain.handle(REMOTE_IPC.browserUpdate, (_e, config: BrowserInput) => browsers.update(config))
  ipcMain.handle(REMOTE_IPC.browserStop, (_e, id: string) => browsers.stop(String(id)))
  ipcMain.handle(REMOTE_IPC.browserReload, (_e, id: string) => browsers.reload(String(id)))
  ipcMain.handle(REMOTE_IPC.browserInteract, (_e, id: string) => browsers.interact(String(id)))
  ipcMain.handle(REMOTE_IPC.browserAudioArm, (e, id: string) => browsers.armAudio(String(id), e.sender))

  ipcMain.handle(REMOTE_IPC.pptPick, async (): Promise<string | null> => {
    const win = deps.getWindow()
    const opts = {
      title: 'Chọn tệp PowerPoint',
      properties: ['openFile' as const],
      filters: [{ name: 'PowerPoint', extensions: PPT_EXTENSIONS.map((x) => x.slice(1)) }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
  ipcMain.handle(REMOTE_IPC.pptExport, (_e, path: string): Promise<PptExportResult> => exportSlides(String(path), cacheDir))

  return async () => {
    browsers.stopAll()
    await streams.stopAll()
  }
}

export { buildStreamDecodeArgs, detectProtocol, maskStreamUrl, validateStreamInput } from './streamArgs'
