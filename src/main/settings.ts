import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type AppSettings } from '@shared/types'

const file = (): string => join(app.getPath('userData'), 'settings.json')

function merge(base: AppSettings, patch: Partial<AppSettings> | undefined): AppSettings {
  return {
    ...base,
    ...patch,
    stream: { ...base.stream, ...(patch?.stream ?? {}) }
  }
}

let cache: AppSettings | null = null

/** Bản đồng bộ cho module ffmpeg (đã nạp khi khởi động; nếu chưa thì mặc định). */
export function getSettingsSync(): AppSettings {
  return cache ?? merge(DEFAULT_SETTINGS, undefined)
}

export async function getSettings(): Promise<AppSettings> {
  if (cache) return cache
  try {
    const raw = JSON.parse(await fs.readFile(file(), 'utf8')) as Partial<AppSettings>
    cache = merge(DEFAULT_SETTINGS, raw)
  } catch {
    cache = merge(DEFAULT_SETTINGS, undefined)
  }
  return cache
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = merge(await getSettings(), patch)
  cache = next
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(file(), JSON.stringify(next, null, 2), 'utf8')
  return next
}
