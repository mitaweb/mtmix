// Windows DWM helpers for the Program output window (Windows only; no-op elsewhere or if the FFI fails).
import type { BrowserWindow } from 'electron'

/** DWMWA_EXCLUDED_FROM_PEEK: the window stays visible while Aero Peek (taskbar thumbnail hover, Show desktop peek) hides others. */
export const DWMWA_EXCLUDED_FROM_PEEK = 12

type SetAttr = (hwnd: bigint, attr: number, value: Int32Array, size: number) => number
let setAttr: SetAttr | null | undefined

function load(): SetAttr | null {
  if (setAttr !== undefined) return setAttr
  setAttr = null
  if (process.platform !== 'win32') return setAttr
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as typeof import('koffi')
    const dwm = koffi.load('dwmapi.dll')
    // HRESULT DwmSetWindowAttribute(HWND hwnd, DWORD dwAttribute, LPCVOID pvAttribute, DWORD cbAttribute)
    setAttr = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32 attr, _In_ int32 *value, uint32 size)') as SetAttr
  } catch {
    setAttr = null
  }
  return setAttr
}

/** Native HWND of a BrowserWindow as bigint (getNativeWindowHandle returns a pointer-sized Buffer). */
export function hwndOf(win: BrowserWindow): bigint {
  const buf = win.getNativeWindowHandle()
  return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0))
}

/** Keep the window visible during Aero Peek. Returns true when DWM accepted the attribute (S_OK). */
export function excludeFromPeek(win: BrowserWindow): boolean {
  const fn = load()
  if (!fn) return false
  try {
    return fn(hwndOf(win), DWMWA_EXCLUDED_FROM_PEEK, Int32Array.of(1), 4) === 0
  } catch {
    return false
  }
}
