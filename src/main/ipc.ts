import { BrowserWindow, desktopCapturer, dialog, ipcMain } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { IPC } from '@shared/ipc'
import type { AppSettings, MediaKind, ScreenSourceInfo } from '@shared/types'
import { filterImageFiles } from '@shared/naturalSort'
import { getSettings, updateSettings } from './settings'
import { applyGlobalShortcuts } from './shortcuts'

const MEDIA_FILTERS: Record<MediaKind, Electron.FileFilter[]> = {
  image: [{ name: 'Hình ảnh', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
  video: [{ name: 'Video', extensions: ['mp4', 'webm', 'mov', 'mkv', 'm4v'] }],
  audio: [{ name: 'Âm thanh', extensions: ['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac'] }]
}

const MEDIA_TITLES: Record<MediaKind, string> = { image: 'Chọn hình ảnh', video: 'Chọn video', audio: 'Chọn tệp âm thanh' }

async function showOpen(win: BrowserWindow | null, opts: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> {
  return win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts)
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.openMedia, async (_e, kind: MediaKind): Promise<string[]> => {
    const r = await showOpen(getWindow(), {
      title: MEDIA_TITLES[kind] ?? MEDIA_TITLES.video,
      properties: ['openFile', 'multiSelections'],
      filters: MEDIA_FILTERS[kind] ?? MEDIA_FILTERS.video
    })
    return r.canceled ? [] : r.filePaths
  })

  ipcMain.handle(IPC.screenSources, async (): Promise<ScreenSourceInfo[]> => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false
    })
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      displayId: s.display_id,
      kind: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnail: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL()
    }))
  })

  ipcMain.handle(IPC.settingsGet, () => getSettings())
  ipcMain.handle(IPC.settingsUpdate, async (_e, patch: Partial<AppSettings>) => {
    const next = await updateSettings(patch)
    if (patch && 'shortcuts' in patch) applyGlobalShortcuts(next.shortcuts)
    return next
  })

  ipcMain.handle(
    IPC.projectSave,
    async (_e, json: string, path: string | null, saveAs: boolean): Promise<string | null> => {
      let target = path
      if (!target || saveAs) {
        const win = getWindow()
        const opts: Electron.SaveDialogOptions = {
          title: 'Lưu dự án MTMix',
          defaultPath: target ?? 'Dự án MTMix.mtmix',
          filters: [{ name: 'Dự án MTMix', extensions: ['mtmix'] }]
        }
        const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
        if (r.canceled || !r.filePath) return null
        target = r.filePath
      }
      await fs.writeFile(target, json, 'utf8')
      return target
    }
  )

  ipcMain.handle(IPC.projectOpen, async (): Promise<{ path: string; json: string } | null> => {
    const r = await showOpen(getWindow(), {
      title: 'Mở dự án MTMix',
      properties: ['openFile'],
      filters: [{ name: 'Dự án MTMix', extensions: ['mtmix'] }]
    })
    if (r.canceled || !r.filePaths[0]) return null
    return { path: r.filePaths[0], json: await fs.readFile(r.filePaths[0], 'utf8') }
  })

  ipcMain.handle(IPC.chooseDirectory, async (): Promise<string | null> => {
    const r = await showOpen(getWindow(), { title: 'Chọn thư mục', properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle(IPC.pickImageFolder, async (): Promise<string[]> => {
    const r = await showOpen(getWindow(), { title: 'Chọn thư mục ảnh', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return []
    const dir = r.filePaths[0]
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      return filterImageFiles(entries.filter((e) => e.isFile()).map((e) => e.name)).map((n) => join(dir, n))
    } catch {
      return []
    }
  })
}
