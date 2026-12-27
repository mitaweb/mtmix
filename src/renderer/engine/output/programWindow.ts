import type { DisplayInfo } from '@shared/types'
import { api } from '../../bridge'
import { isProgramStill, onProgramFrame, programCanvas } from '../engine'
import { ProgramOutputWindow } from './ProgramOutputWindow'

/** Một cửa sổ Program output duy nhất cho cả app (nút Output và phím tắt dùng chung). */
export const programOutput = new ProgramOutputWindow(programCanvas, () => api.listDisplays(), onProgramFrame, 30, isProgramStill)

let lastDisplayId: number | null = null
let currentDisplayId: number | null = null
const openedCbs = new Set<(displayId: number) => void>()

/** Màn hình đang chiếu output (null nếu đóng). */
export function currentOutputDisplayId(): number | null {
  return programOutput.isOpen ? currentDisplayId : null
}

/** Báo mỗi khi output vừa mở (nút, phím tắt hay tự động) để nút Output cập nhật trạng thái. */
export function onProgramOutputOpened(cb: (displayId: number) => void): () => void {
  openedCbs.add(cb)
  return () => openedCbs.delete(cb)
}

/** Màn hình mặc định khi mở bằng phím tắt: màn đã dùng lần trước, nếu không thì màn phụ đầu tiên, cuối cùng màn chính. */
export function pickOutputDisplay(displays: readonly DisplayInfo[], lastId: number | null): DisplayInfo | undefined {
  return displays.find((d) => d.id === lastId) ?? displays.find((d) => !d.primary) ?? displays.find((d) => d.primary) ?? displays[0]
}

export type OutputButtonAction = { kind: 'open'; displayId: number } | { kind: 'menu'; singleDisplay: boolean }

/**
 * Bấm nút Output: có màn hình phụ thì chiếu thẳng ra màn hình phụ (màn 2); chỉ có một màn hình
 * (máy chiếu để "Nhân bản" hoặc chưa cắm) thì mở menu kèm gợi ý; output đang mở thì mở menu để đổi / đóng.
 */
export function outputButtonAction(isOpen: boolean, displays: readonly DisplayInfo[]): OutputButtonAction {
  const secondary = displays.find((d) => !d.primary)
  if (!isOpen && secondary) return { kind: 'open', displayId: secondary.id }
  return { kind: 'menu', singleDisplay: !secondary }
}

export async function openProgramOutputOn(displayId: number): Promise<boolean> {
  if (programOutput.isOpen) programOutput.close()
  const ok = await programOutput.open(displayId)
  if (ok) {
    lastDisplayId = displayId
    currentDisplayId = displayId
    openedCbs.forEach((cb) => cb(displayId))
  }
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
