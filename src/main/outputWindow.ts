// Cua so "Program output" fullscreen. Renderer chinh mo bang
// window.open('about:blank', 'mtmix-output', features) -> child dung chung process renderer, nen
// <video>.srcObject = programCanvas.captureStream() chay zero-copy, khong IPC theo frame.
import { screen, shell } from 'electron'
import { excludeFromPeek } from './win/dwm'
import type { BrowserWindow, BrowserWindowConstructorOptions, IpcMain } from 'electron'

export const OUTPUT_FRAME_NAME = 'mtmix-output'
export const OUTPUT_IPC_LIST_DISPLAYS = 'output:list-displays'

export interface DisplayInfo {
  id: number
  label: string
  bounds: { x: number; y: number; width: number; height: number }
  primary: boolean
}

interface DisplayLike {
  id: number
  label?: string
  bounds: { x: number; y: number; width: number; height: number }
}

/** Pure: Display[] -> DisplayInfo[] (nhan tieng Viet, danh so). */
export function describeDisplays(displays: DisplayLike[], primaryId: number): DisplayInfo[] {
  return displays.map((d, i) => {
    const primary = d.id === primaryId
    const name = d.label && d.label.trim() ? d.label.trim() : `Màn hình ${i + 1}`
    return {
      id: d.id,
      label: `${name} - ${d.bounds.width}x${d.bounds.height}${primary ? ' (chính)' : ''}`,
      bounds: { ...d.bounds },
      primary
    }
  })
}

export function listDisplays(): DisplayInfo[] {
  return describeDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id)
}

/** Pure: parse features string "display=3,left=0,..." (chi lay display). */
export function parseDisplayId(features: string): number | null {
  const m = /(?:^|,)\s*display=(-?\d+)\s*(?:,|$)/.exec(features)
  return m ? Number(m[1]) : null
}

/** Pure: chon display theo id; khong thay thi roi ve display chinh / dau tien. */
export function pickDisplay<T extends { id: number }>(displays: T[], id: number | null, primaryId: number): T | undefined {
  return displays.find((d) => d.id === id) ?? displays.find((d) => d.id === primaryId) ?? displays[0]
}

/** Pure: option cho BrowserWindow output. */
export function buildOutputWindowOptions(bounds: DisplayInfo['bounds']): BrowserWindowConstructorOptions {
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    fullscreen: true,
    fullscreenable: true,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: 'MTMix - Program Output',
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  }
}

/**
 * Goi mot lan sau khi tao mainWindow (thay setWindowOpenHandler cu trong index.ts).
 * Chi cho phep frameName 'mtmix-output'; link http(s) mo bang trinh duyet mac dinh; con lai deny.
 */
export function configureOutputWindows(mainWindow: BrowserWindow): void {
  const wc = mainWindow.webContents
  wc.setWindowOpenHandler(({ url, frameName, features }) => {
    if (frameName === OUTPUT_FRAME_NAME) {
      const d = pickDisplay(screen.getAllDisplays(), parseDisplayId(features), screen.getPrimaryDisplay().id)
      if (!d) return { action: 'deny' }
      return { action: 'allow', overrideBrowserWindowOptions: buildOutputWindowOptions(d.bounds) }
    }
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  wc.on('did-create-window', (child, details) => {
    if (details.frameName !== OUTPUT_FRAME_NAME) return
    child.setMenu(null)
    // Màn chiếu luôn giữ hình, dù người điều khiển bấm / rê chuột đi đâu trên màn hình chính:
    // - Aero Peek (rê chuột lên ô xem trước trên taskbar) không được làm trong suốt cửa sổ output;
    // - bị thu nhỏ (Win + D, Show desktop) thì hiện lại ngay;
    // - trên màn hình phụ thì nằm trên cùng (không đặt trên màn chính để không che giao diện MTMix).
    excludeFromPeek(child)
    child.on('minimize', () => {
      if (!child.isDestroyed()) child.restore()
    })
    const onSecondary = (): boolean => {
      const b = child.getBounds()
      return screen.getDisplayMatching(b).id !== screen.getPrimaryDisplay().id
    }
    if (onSecondary()) child.setAlwaysOnTop(true, 'screen-saver')
    child.webContents.on('will-navigate', (e) => e.preventDefault())
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Esc dong cua so (bat o main de chac chan ke ca khi document chua co focus).
    child.webContents.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        e.preventDefault()
        child.close()
      }
    })
  })
}

export function registerOutputWindowIpc(ipcMain: Pick<IpcMain, 'handle'>): void {
  ipcMain.handle(OUTPUT_IPC_LIST_DISPLAYS, () => listDisplays())
}
