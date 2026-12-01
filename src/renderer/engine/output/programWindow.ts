import type { DisplayInfo } from '@shared/types'
import { api } from '../../bridge'
import { programCanvas } from '../engine'
import { ProgramOutputWindow } from './ProgramOutputWindow'

/** Một cửa sổ Program output duy nhất cho cả app (nút Output và phím tắt dùng chung). */
export const programOutput = new ProgramOutputWindow(programCanvas, () => api.listDisplays())

let lastDisplayId: number | null = null

/** Màn hình mặc định khi mở bằng phím tắt: màn đã dùng lần trước, nếu không thì màn phụ đầu tiên, cuối cùng màn chính. */
export function pickOutputDisplay(displays: readonly DisplayInfo[], lastId: number | null): DisplayInfo | undefined {
  return displays.find((d) => d.id === lastId) ?? displays.find((d) => !d.primary) ?? displays.find((d) => d.primary) ?? displays[0]
}

export async function openProgramOutputOn(displayId: number): Promise<boolean> {
  if (programOutput.isOpen) programOutput.close()
  const ok = await programOutput.open(displayId)
  if (ok) lastDisplayId = displayId
  return ok
}

export async function openProgramOutputDefault(): Promise<boolean> {
  if (programOutput.isOpen) return true
  const d = pickOutputDisplay(await api.listDisplays(), lastDisplayId)
  return d ? openProgramOutputOn(d.id) : false
}

export function closeProgramOutput(): void {
  programOutput.close()
}
