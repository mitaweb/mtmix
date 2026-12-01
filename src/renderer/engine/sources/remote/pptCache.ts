import type { PptExportResult } from '@shared/remoteInputs'
import { NO_ELECTRON_MESSAGE, remoteApi } from './remoteApi'

const memo = new Map<string, Promise<PptExportResult>>()

/** Xuất (hoặc lấy từ cache của main) danh sách ảnh slide. Kết quả lỗi không được nhớ để còn thử lại. */
export function loadSlides(path: string): Promise<PptExportResult> {
  const hit = memo.get(path)
  if (hit) return hit
  const api = remoteApi()
  const p: Promise<PptExportResult> = api
    ? api.powerpoint.export(path).catch((e: Error) => ({ ok: false, slides: [], error: e.message }))
    : Promise.resolve({ ok: false, slides: [], error: NO_ELECTRON_MESSAGE })
  memo.set(path, p)
  void p.then((r) => {
    if (!r.ok && memo.get(path) === p) memo.delete(path)
  })
  return p
}

/** Buộc xuất lại lần tới (khi người dùng sửa file .pptx). */
export function forgetSlides(path: string): void {
  memo.delete(path)
}
