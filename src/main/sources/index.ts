import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { REMOTE_IPC, type BrowserInput, type PptExportResult, type StreamInput } from '../../shared/remoteInputs'
import { BrowserHost } from './browserHost'
import type { PptLiveCommand } from '../../shared/pptLive'
import { exportSlides, PPT_EXTENSIONS } from './pptExport'
import { PptCapture } from './pptCapture'
import { PptLiveHost } from './pptLive'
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
  const capture = new PptCapture({
    sendFrame: (id, data) => sendToWindow(REMOTE_IPC.pptLiveFrame, { id, data }),
    getFfmpegPath: deps.getFfmpegPath,
    nudge: (id) => ppt.command(id, { cmd: 'nudge' })
  })
  const ppt = new PptLiveHost({
    send: (state) => {
      capture.sync(state)
      sendToWindow(REMOTE_IPC.pptLiveState, state)
    },
    scriptPath: join(app.getPath('userData'), 'ppt-live.ps1')
  })
  const cacheDir = deps.pptCacheDir ?? join(app.getPath('userData'), 'ppt-cache')

  ipcMain.handle(REMOTE_IPC.streamStart, (_e, config: StreamInput) => streams.start(config))
  ipcMain.handle(REMOTE_IPC.streamStop, (_e, id: string) => streams.stop(String(id)))

  ipcMain.handle(REMOTE_IPC.browserStart, (e, config: BrowserInput) => browsers.start(config, e.sender))
  ipcMain.handle(REMOTE_IPC.browserUpdate, (_e, config: BrowserInput) => browsers.update(config))
  ipcMain.handle(REMOTE_IPC.browserStop, (_e, id: string) => browsers.stop(String(id)))
  ipcMain.handle(REMOTE_IPC.browserReload, (_e, id: string) => browsers.reload(String(id)))
  ipcMain.handle(REMOTE_IPC.browserInteract, (_e, id: string) => browsers.interact(String(id)))
  ipcMain.handle(REMOTE_IPC.browserPickHtml, async (): Promise<string | null> => {
    const win = deps.getWindow()
    const opts = {
      title: 'Chọn tệp HTML',
      properties: ['openFile' as const],
      filters: [{ name: 'Trang HTML', extensions: ['html', 'htm'] }]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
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

  ipcMain.handle(REMOTE_IPC.pptLiveStart, async (_e, id: string, path: string, slide?: number) => {
    const r = await ppt.start(String(id), String(path), typeof slide === 'number' ? slide : 1)
    // PowerPoint vừa lấy tiêu điểm khi bắt đầu chiếu: trả tiêu điểm (phím clicker, Space...) về MTMix.
    const win = deps.getWindow()
    if (r.ok && win && !win.isDestroyed()) win.focus()
    return r
  })
  ipcMain.handle(REMOTE_IPC.pptLiveCommand, (_e, id: string, cmd: PptLiveCommand) => ppt.command(String(id), cmd))
  ipcMain.handle(REMOTE_IPC.pptLiveStop, (_e, id: string) => ppt.stop(String(id)))
  return async () => {
    capture.stopAll()
    await ppt.stopAll()
    browsers.stopAll()
    await streams.stopAll()
  }
}

export { buildStreamDecodeArgs, detectProtocol, maskStreamUrl, validateStreamInput } from './streamArgs'
