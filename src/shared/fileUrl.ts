import { FILE_SCHEME } from './ipc'

export function toFileUrl(path: string): string {
  return `${FILE_SCHEME}://local/${encodeURIComponent(path)}`
}

/** Ngược lại của toFileUrl; trả null nếu URL không đúng dạng. */
export function fromFileUrl(url: string): string | null {
  const prefix = `${FILE_SCHEME}://local/`
  if (!url.startsWith(prefix)) return null
  const rest = url.slice(prefix.length).split(/[?#]/)[0]
  try {
    return decodeURIComponent(rest)
  } catch {
    return null
  }
}
