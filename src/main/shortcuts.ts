import { BrowserWindow, dialog, globalShortcut, ipcMain } from 'electron'
import { promises as fs } from 'node:fs'
import { IPC } from '@shared/ipc'
import { isGlobalAllowed, planGlobalRegistrations, toElectronAccelerator, type Binding } from '@shared/shortcuts'
import type { GlobalShortcutStatus } from '@shared/types'
import { getSettingsSync } from './settings'

/** Bỏ qua lần kích hoạt lặp của cùng một phím toàn cục trong khoảng này. */
const GLOBAL_REPEAT_GUARD_MS = 250
const lastFired = new Map<string, number>()

let bindings: Binding[] = []
let suspended = false
let status: GlobalShortcutStatus = { registered: [], failed: [] }
const held = new Set<string>() // accelerator do MTMix đang giữ
let getWin: () => BrowserWindow | null = () => null

function push(): void {
  const w = getWin()
  if (w && !w.isDestroyed()) w.webContents.send(IPC.shortcutsStatusPush, status)
}

function releaseAll(): void {
  for (const a of held) globalShortcut.unregister(a)
  held.clear()
}

/** Đăng ký lại toàn bộ phím toàn cục theo danh sách hiện tại (huỷ cái cũ trước). */
export function applyGlobalShortcuts(next?: Binding[]): GlobalShortcutStatus {
  if (next) bindings = next
  releaseAll()
  const plan = planGlobalRegistrations(bindings)
  const registered: string[] = []
  const failed = plan.invalid.map((i) => ({ ...i }))
  if (!suspended) {
    for (const e of plan.entries) {
      let ok = false
      let reason = 'Phím đang được ứng dụng khác sử dụng.'
      try {
        ok = globalShortcut.register(e.accelerator, () => {
          const w = getWin()
          if (!w || w.isDestroyed()) return
          // Giữ phím: Windows tự lặp phím (~30 ms) → chặn để một lần giữ không Cut / chuyển slide nhiều lần.
          const now = Date.now()
          if (now - (lastFired.get(e.accelerator) ?? 0) < GLOBAL_REPEAT_GUARD_MS) return
          lastFired.set(e.accelerator, now)
          for (const id of e.ids) w.webContents.send(IPC.shortcutsTrigger, id)
        })
      } catch {
        reason = 'Phím không hợp lệ.'
      }
      if (ok) {
        held.add(e.accelerator)
        registered.push(...e.ids)
      } else {
        for (const id of e.ids) failed.push({ id, keys: e.keys, reason })
      }
    }
  }
  status = { registered, failed }
  push()
  return status
}

export function disposeGlobalShortcuts(): void {
  releaseAll()
  globalShortcut.unregisterAll()
}

export function registerShortcutIpc(getWindow: () => BrowserWindow | null): void {
  getWin = getWindow

  ipcMain.handle(IPC.shortcutsStatus, () => status)

  ipcMain.on(IPC.shortcutsSuspend, (_e, s: unknown) => {
    suspended = s === true
    applyGlobalShortcuts()
  })

  // Thử đăng ký: nếu chính MTMix đang giữ phím thì coi là ổn.
  ipcMain.handle(IPC.shortcutsProbe, (_e, keys: unknown): { ok: boolean; reason?: string } => {
    if (typeof keys !== 'string' || !isGlobalAllowed(keys)) return { ok: false, reason: 'Phím này không dùng được làm phím toàn cục.' }
    const accel = toElectronAccelerator(keys)!
    if (held.has(accel)) return { ok: true }
    try {
      if (!globalShortcut.register(accel, () => undefined)) return { ok: false, reason: 'Phím đang được ứng dụng khác sử dụng.' }
      globalShortcut.unregister(accel)
      return { ok: true }
    } catch {
      return { ok: false, reason: 'Phím không hợp lệ.' }
    }
  })

  ipcMain.handle(IPC.shortcutsExport, async (_e, json: unknown): Promise<string | null> => {
    if (typeof json !== 'string') return null
    const w = getWindow()
    const opts: Electron.SaveDialogOptions = {
      title: 'Xuất phím tắt MTMix',
      defaultPath: 'MTMix-phim-tat.json',
      filters: [{ name: 'Phím tắt MTMix (JSON)', extensions: ['json'] }]
    }
    const r = w ? await dialog.showSaveDialog(w, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    await fs.writeFile(r.filePath, json, 'utf8')
    return r.filePath
  })

  ipcMain.handle(IPC.shortcutsImport, async (): Promise<string | null> => {
    const w = getWindow()
    const opts: Electron.OpenDialogOptions = {
      title: 'Nhập phím tắt MTMix',
      properties: ['openFile'],
      filters: [{ name: 'Phím tắt MTMix (JSON)', extensions: ['json'] }]
    }
    const r = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    const st = await fs.stat(r.filePaths[0])
    if (st.size > 2_000_000) return null
    return fs.readFile(r.filePaths[0], 'utf8')
  })

  // Khởi động: đăng ký theo cài đặt đã nạp.
  applyGlobalShortcuts(getSettingsSync().shortcuts)
}
