import { sanitizeBindings } from './shortcuts'
import type { AppSettings } from './types'

/** Gộp patch (hoặc tệp cài đặt đọc từ đĩa) vào cài đặt gốc. Thiếu / hỏng phím tắt => giữ bản gốc (tệp cũ => mặc định). */
export function mergeSettings(base: AppSettings, patch: Partial<AppSettings> | undefined): AppSettings {
  return {
    ...base,
    ...patch,
    stream: { ...base.stream, ...(patch?.stream ?? {}) },
    shortcuts: sanitizeBindings(patch?.shortcuts) ?? base.shortcuts,
    autoOutputSecondary: typeof patch?.autoOutputSecondary === 'boolean' ? patch.autoOutputSecondary : base.autoOutputSecondary,
    perfLog: typeof patch?.perfLog === 'boolean' ? patch.perfLog : base.perfLog
  }
}
