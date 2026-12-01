// Logic thuần cho cập nhật từ GitHub Releases (không phụ thuộc Electron/Node): so sánh phiên bản,
// chọn file tải theo kiểu cài đặt, làm sạch ghi chú phát hành, tiến độ, lỗi tiếng Việt.

/** installer = bản cài đặt NSIS; portable = thư mục giải nén từ zip; dev = chạy từ mã nguồn (không tự cập nhật). */
export type InstallKind = 'installer' | 'portable' | 'dev'

export type UpdateErrorCode =
  | 'offline'
  | 'rate-limit'
  | 'no-release'
  | 'asset-missing'
  | 'http'
  | 'checksum'
  | 'size'
  | 'extract'
  | 'not-writable'
  | 'dev-build'
  | 'cancelled'
  | 'launch'
  | 'unknown'

export interface NoteLine {
  kind: 'heading' | 'item' | 'text'
  text: string
}

export interface UpdateInfo {
  version: string
  publishedAt: string
  notes: NoteLine[]
  size: number
  assetName: string
  downloadUrl: string
  /** latest.yml của cùng bản phát hành (nếu có) để kiểm tra sha512 bản cài đặt. */
  checksumUrl: string | null
  pageUrl: string
}

export type UpdateState =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'uptodate'; checkedAt: number }
  | { phase: 'available'; info: UpdateInfo }
  | { phase: 'downloading'; info: UpdateInfo; received: number; total: number }
  | { phase: 'preparing'; info: UpdateInfo }
  | { phase: 'ready'; info: UpdateInfo }
  | { phase: 'error'; code: UpdateErrorCode; message: string; info?: UpdateInfo }

export interface UpdaterInfo {
  currentVersion: string
  installKind: InstallKind
  state: UpdateState
}

// ---------- Phiên bản ----------

export interface ParsedVersion {
  major: number
  minor: number
  patch: number
  prerelease: boolean
}

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

export function parseVersion(text: string): ParsedVersion | null {
  const m = VERSION_RE.exec(String(text ?? '').trim())
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] !== undefined }
}

/** So sánh số (không so chuỗi). null nếu một bên không phải phiên bản. Bỏ qua hậu tố prerelease khi so số. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) return null
  for (const k of ['major', 'minor', 'patch'] as const) {
    if (x[k] !== y[k]) return x[k] > y[k] ? 1 : -1
  }
  return 0
}

// ---------- Kiểu cài đặt ----------

export const PRODUCT_NAME = 'MTMix'
export const UNINSTALLER_NAME = `Uninstall ${PRODUCT_NAME}.exe`

export function detectInstallKind(o: { isPackaged: boolean; exeDir: string; exists: (path: string) => boolean }): InstallKind {
  if (!o.isPackaged) return 'dev'
  const dir = o.exeDir.replace(/[\\/]+$/, '')
  return o.exists(`${dir}\\${UNINSTALLER_NAME}`) ? 'installer' : 'portable'
}

export function expectedAssetName(kind: InstallKind, version: string): string | null {
  if (kind === 'installer') return `${PRODUCT_NAME}-Setup-${version}.exe`
  if (kind === 'portable') return `${PRODUCT_NAME}-${version}-win-x64.zip`
  return null
}

// ---------- Release GitHub ----------

export interface GithubAsset {
  name: string
  size: number
  browser_download_url: string
}

export interface GithubRelease {
  tag_name: string
  name?: string | null
  body?: string | null
  published_at?: string | null
  html_url?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GithubAsset[]
}

export function isTrustedDownloadUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return false
    const h = u.hostname.toLowerCase()
    return h === 'github.com' || h.endsWith('.github.com') || h === 'githubusercontent.com' || h.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

function isHttpUrl(url: string): boolean {
  try {
    const p = new URL(url).protocol
    return p === 'https:' || p === 'http:'
  } catch {
    return false
  }
}

export type ReleaseEvaluation =
  | { status: 'uptodate' }
  | { status: 'available'; info: UpdateInfo }
  | { status: 'error'; code: UpdateErrorCode }

export function evaluateRelease(
  release: GithubRelease,
  o: { currentVersion: string; kind: InstallKind; allowAnyHost: boolean }
): ReleaseEvaluation {
  if (o.kind === 'dev') return { status: 'error', code: 'dev-build' }
  const tag = parseVersion(release.tag_name)
  if (!tag) return { status: 'error', code: 'no-release' }
  if (release.draft || release.prerelease || tag.prerelease) return { status: 'uptodate' }
  const cmp = compareVersions(release.tag_name, o.currentVersion)
  if (cmp === null) return { status: 'error', code: 'no-release' }
  if (cmp <= 0) return { status: 'uptodate' }

  const version = release.tag_name.trim().replace(/^v/, '')
  const wanted = expectedAssetName(o.kind, version)
  const ok = (url: string): boolean => (o.allowAnyHost ? isHttpUrl(url) : isTrustedDownloadUrl(url))
  const assets = release.assets ?? []
  const asset = assets.find((a) => a.name === wanted && ok(a.browser_download_url))
  if (!asset) return { status: 'error', code: 'asset-missing' }
  const yml = assets.find((a) => a.name === 'latest.yml' && ok(a.browser_download_url))
  return {
    status: 'available',
    info: {
      version,
      publishedAt: release.published_at ?? '',
      notes: sanitizeNotes(release.body),
      size: Number(asset.size) || 0,
      assetName: asset.name,
      downloadUrl: asset.browser_download_url,
      checksumUrl: yml?.browser_download_url ?? null,
      pageUrl: release.html_url ?? ''
    }
  }
}

// ---------- Ghi chú phát hành ----------

const MAX_NOTE_LINES = 60
const MAX_NOTE_LEN = 400

function plain(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
}

/** Markdown → danh sách dòng văn bản thuần. Không bao giờ trả HTML: renderer chỉ hiển thị như text. */
export function sanitizeNotes(md: string | null | undefined): NoteLine[] {
  if (typeof md !== 'string' || !md) return []
  const stripped = md
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
  const lines: NoteLine[] = []
  for (const raw of stripped.split('\n')) {
    let line = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
    if (!line) continue
    let kind: NoteLine['kind'] = 'text'
    const h = /^#{1,6}\s+(.*)$/.exec(line)
    const li = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (h) {
      kind = 'heading'
      line = h[1]
    } else if (li) {
      kind = 'item'
      line = li[1]
    }
    line = plain(line)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/[<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!line) continue
    lines.push({ kind, text: line.slice(0, MAX_NOTE_LEN) })
    if (lines.length >= MAX_NOTE_LINES) break
  }
  return lines
}

// ---------- Tiến độ ----------

export function progressPercent(received: number, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(received)) return null
  return Math.min(100, Math.max(0, Math.floor((received / total) * 100)))
}

export function formatMegabytes(bytes: number): string {
  return `${(Math.max(0, bytes) / 1048576).toFixed(1).replace('.', ',')} MB`
}

// ---------- Lỗi ----------

export interface GithubFailure {
  code: UpdateErrorCode
  retryAfterMin?: number
}

/** Phân loại phản hồi lỗi của GitHub REST. headers: khoá chữ thường. */
export function githubFailure(o: { status: number; headers: Record<string, string | undefined>; now: number }): GithubFailure {
  const h = o.headers
  if (o.status === 404) return { code: 'no-release' }
  if (o.status === 403 || o.status === 429) {
    const retry = Number(h['retry-after'])
    if (Number.isFinite(retry) && retry > 0) return { code: 'rate-limit', retryAfterMin: Math.max(1, Math.ceil(retry / 60)) }
    if (h['x-ratelimit-remaining'] === '0') {
      const reset = Number(h['x-ratelimit-reset'])
      const mins = Number.isFinite(reset) ? Math.ceil((reset * 1000 - o.now) / 60000) : 1
      return { code: 'rate-limit', retryAfterMin: Math.max(1, mins) }
    }
    if (o.status === 429) return { code: 'rate-limit', retryAfterMin: 1 }
  }
  return { code: 'http' }
}

export function updateErrorMessage(code: UpdateErrorCode, extra: { retryAfterMin?: number; detail?: string }): string {
  switch (code) {
    case 'offline':
      return 'Không kết nối được tới GitHub. Kiểm tra kết nối mạng rồi thử lại.'
    case 'rate-limit':
      return `GitHub tạm giới hạn số lần kiểm tra từ mạng này. Hãy thử lại sau khoảng ${extra.retryAfterMin ?? 5} phút.`
    case 'no-release':
      return 'Chưa tìm thấy bản phát hành hợp lệ trên GitHub.'
    case 'asset-missing':
      return 'Bản phát hành mới chưa có tệp phù hợp để tải (có thể đang được tải lên). Hãy thử lại sau ít phút.'
    case 'http':
      return `GitHub trả về lỗi${extra.detail ? ` (${extra.detail})` : ''}. Hãy thử lại sau.`
    case 'checksum':
      return 'Tệp tải về không khớp mã kiểm tra (sha512), đã bỏ tệp này. Hãy thử lại.'
    case 'size':
      return 'Tệp tải về bị thiếu hoặc sai dung lượng, đã bỏ tệp này. Hãy thử lại.'
    case 'extract':
      return `Không giải nén được bản cập nhật${extra.detail ? ` (${extra.detail})` : ''}. Hãy thử lại hoặc tải bản mới thủ công.`
    case 'not-writable':
      return 'MTMix không có quyền ghi vào thư mục đang chạy (ví dụ nằm trong Program Files). Hãy tải bản mới từ trang GitHub Releases và giải nén/cài đặt thủ công.'
    case 'dev-build':
      return 'Bản đang chạy từ mã nguồn (chế độ phát triển) nên không tự cập nhật được.'
    case 'cancelled':
      return 'Đã huỷ cập nhật.'
    case 'launch':
      return `Không khởi chạy được trình cập nhật${extra.detail ? ` (${extra.detail})` : ''}. Hãy tải bản mới thủ công.`
    default:
      return `Có lỗi không xác định khi cập nhật${extra.detail ? ` (${extra.detail})` : ''}.`
  }
}

// ---------- latest.yml của electron-builder ----------

/** Đọc sha512 + size của một tệp trong latest.yml (định dạng electron-builder, không cần thư viện YAML). */
export function parseLatestYml(text: string, fileName: string): { sha512: string; size: number } | null {
  const lines = String(text ?? '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*-\s*url:\s*(.+?)\s*$/.exec(lines[i])
    if (!m || m[1].replace(/^['"]|['"]$/g, '') !== fileName) continue
    let sha = ''
    let size = 0
    for (let j = i + 1; j < lines.length && !/^\s*-\s/.test(lines[j]) && /^\s+\S/.test(lines[j]); j++) {
      const s = /^\s+sha512:\s*(.+?)\s*$/.exec(lines[j])
      const z = /^\s+size:\s*(\d+)\s*$/.exec(lines[j])
      if (s) sha = s[1].replace(/^['"]|['"]$/g, '')
      if (z) size = Number(z[1])
    }
    return sha ? { sha512: sha, size } : null
  }
  return null
}
