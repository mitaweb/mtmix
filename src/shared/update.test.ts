import { describe, expect, it } from 'vitest'
import {
  compareVersions,
  detectInstallKind,
  evaluateRelease,
  expectedAssetName,
  formatMegabytes,
  githubFailure,
  isTrustedDownloadUrl,
  parseLatestYml,
  parseVersion,
  progressPercent,
  sanitizeNotes,
  updateErrorMessage,
  type GithubRelease
} from './update'

describe('parseVersion / compareVersions', () => {
  it('accepts a leading v and ignores build metadata', () => {
    expect(parseVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: false })
    expect(parseVersion('1.2.3+build5')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: false })
  })

  it('flags prerelease tags and rejects garbage', () => {
    expect(parseVersion('1.0.0-beta.1')?.prerelease).toBe(true)
    expect(parseVersion('v2.0.0-rc1')?.prerelease).toBe(true)
    expect(parseVersion('latest')).toBeNull()
    expect(parseVersion('1.2')).toBeNull()
    expect(parseVersion('')).toBeNull()
  })

  it('compares numerically, not lexically', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1)
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.2.3', '1.2.4')).toBe(-1)
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1)
  })

  it('returns null when either side is not a version', () => {
    expect(compareVersions('abc', '1.0.0')).toBeNull()
  })
})

describe('detectInstallKind', () => {
  const dir = 'C:\\Apps\\MTMix'
  it('is "installer" when the NSIS uninstaller sits next to the exe', () => {
    const exists = (p: string): boolean => p === 'C:\\Apps\\MTMix\\Uninstall MTMix.exe'
    expect(detectInstallKind({ isPackaged: true, exeDir: dir, exists })).toBe('installer')
  })
  it('is "portable" for an extracted zip folder', () => {
    expect(detectInstallKind({ isPackaged: true, exeDir: dir, exists: () => false })).toBe('portable')
  })
  it('is "dev" when not packaged, whatever is on disk', () => {
    expect(detectInstallKind({ isPackaged: false, exeDir: dir, exists: () => true })).toBe('dev')
  })
})

describe('expectedAssetName', () => {
  it('maps install kind to release asset', () => {
    expect(expectedAssetName('installer', '0.2.0')).toBe('MTMix-Setup-0.2.0.exe')
    expect(expectedAssetName('portable', '0.2.0')).toBe('MTMix-0.2.0-win-x64.zip')
    expect(expectedAssetName('dev', '0.2.0')).toBeNull()
  })
})

const release = (over: Partial<GithubRelease> = {}): GithubRelease => ({
  tag_name: 'v0.2.0',
  name: 'MTMix 0.2.0',
  body: '## Mới\n- Tự cập nhật',
  published_at: '2026-12-02T03:04:05Z',
  html_url: 'https://github.com/mitaweb/mtmix/releases/tag/v0.2.0',
  draft: false,
  prerelease: false,
  assets: [
    { name: 'MTMix-0.2.0-win-x64.zip', size: 1000, browser_download_url: 'https://github.com/mitaweb/mtmix/releases/download/v0.2.0/MTMix-0.2.0-win-x64.zip' },
    { name: 'MTMix-Setup-0.2.0.exe', size: 2000, browser_download_url: 'https://github.com/mitaweb/mtmix/releases/download/v0.2.0/MTMix-Setup-0.2.0.exe' },
    { name: 'latest.yml', size: 300, browser_download_url: 'https://github.com/mitaweb/mtmix/releases/download/v0.2.0/latest.yml' }
  ],
  ...over
})

describe('evaluateRelease', () => {
  const base = { currentVersion: '0.1.0', allowAnyHost: false }

  it('offers the zip for a portable install', () => {
    const r = evaluateRelease(release(), { ...base, kind: 'portable' })
    expect(r.status).toBe('available')
    if (r.status !== 'available') return
    expect(r.info).toMatchObject({
      version: '0.2.0',
      publishedAt: '2026-12-02T03:04:05Z',
      size: 1000,
      assetName: 'MTMix-0.2.0-win-x64.zip',
      downloadUrl: 'https://github.com/mitaweb/mtmix/releases/download/v0.2.0/MTMix-0.2.0-win-x64.zip',
      checksumUrl: 'https://github.com/mitaweb/mtmix/releases/download/v0.2.0/latest.yml'
    })
    expect(r.info.notes[0]).toEqual({ kind: 'heading', text: 'Mới' })
  })

  it('offers the setup exe for an installed copy', () => {
    const r = evaluateRelease(release(), { ...base, kind: 'installer' })
    expect(r.status === 'available' && r.info.assetName).toBe('MTMix-Setup-0.2.0.exe')
  })

  it('is up to date when versions are equal or the release is older', () => {
    expect(evaluateRelease(release(), { ...base, currentVersion: '0.2.0', kind: 'portable' }).status).toBe('uptodate')
    expect(evaluateRelease(release(), { ...base, currentVersion: '1.0.0', kind: 'portable' }).status).toBe('uptodate')
  })

  it('ignores prerelease tags, drafts and flagged prereleases', () => {
    expect(evaluateRelease(release({ tag_name: 'v0.3.0-beta.1' }), { ...base, kind: 'portable' }).status).toBe('uptodate')
    expect(evaluateRelease(release({ prerelease: true }), { ...base, kind: 'portable' }).status).toBe('uptodate')
    expect(evaluateRelease(release({ draft: true }), { ...base, kind: 'portable' }).status).toBe('uptodate')
  })

  it('reports asset-missing when the matching file was not uploaded', () => {
    const r = evaluateRelease(release({ assets: [] }), { ...base, kind: 'portable' })
    expect(r).toMatchObject({ status: 'error', code: 'asset-missing' })
  })

  it('refuses an update on dev builds', () => {
    expect(evaluateRelease(release(), { ...base, kind: 'dev' })).toMatchObject({ status: 'error', code: 'dev-build' })
  })

  it('refuses download URLs outside GitHub unless overridden for testing', () => {
    const evil = release({ assets: [{ name: 'MTMix-0.2.0-win-x64.zip', size: 1, browser_download_url: 'https://evil.example/x.zip' }] })
    expect(evaluateRelease(evil, { ...base, kind: 'portable' })).toMatchObject({ status: 'error', code: 'asset-missing' })
    expect(evaluateRelease(evil, { ...base, kind: 'portable', allowAnyHost: true }).status).toBe('available')
  })

  it('treats a malformed tag as an error, not as "up to date"', () => {
    expect(evaluateRelease(release({ tag_name: 'nightly' }), { ...base, kind: 'portable' })).toMatchObject({ status: 'error', code: 'no-release' })
  })
})

describe('isTrustedDownloadUrl', () => {
  it('accepts https GitHub hosts only', () => {
    expect(isTrustedDownloadUrl('https://github.com/a/b/releases/download/v1/x.zip')).toBe(true)
    expect(isTrustedDownloadUrl('https://objects.githubusercontent.com/x')).toBe(true)
    expect(isTrustedDownloadUrl('http://github.com/x')).toBe(false)
    expect(isTrustedDownloadUrl('https://github.com.evil.io/x')).toBe(false)
    expect(isTrustedDownloadUrl('file:///C:/x')).toBe(false)
    expect(isTrustedDownloadUrl('not a url')).toBe(false)
  })
})

describe('progressPercent / formatMegabytes', () => {
  it('computes whole percent clamped to 0..100', () => {
    expect(progressPercent(50, 200)).toBe(25)
    expect(progressPercent(999, 1000)).toBe(99)
    expect(progressPercent(5000, 1000)).toBe(100)
    expect(progressPercent(-5, 1000)).toBe(0)
  })
  it('is null when the total is unknown', () => {
    expect(progressPercent(10, 0)).toBeNull()
    expect(progressPercent(10, Number.NaN)).toBeNull()
  })
  it('formats megabytes with a Vietnamese decimal comma', () => {
    expect(formatMegabytes(241_720_778)).toBe('230,5 MB')
    expect(formatMegabytes(0)).toBe('0,0 MB')
  })
})

describe('sanitizeNotes', () => {
  it('turns markdown into plain lines with a kind', () => {
    const out = sanitizeNotes('## Mới\r\n- **Tự** cập nhật\n* Sửa [lỗi](https://x.io)\n1. Một\n\nĐoạn văn `code`.')
    expect(out).toEqual([
      { kind: 'heading', text: 'Mới' },
      { kind: 'item', text: 'Tự cập nhật' },
      { kind: 'item', text: 'Sửa lỗi' },
      { kind: 'item', text: 'Một' },
      { kind: 'text', text: 'Đoạn văn code.' }
    ])
  })

  it('strips raw HTML, comments and decodes basic entities so nothing is injectable', () => {
    const out = sanitizeNotes('<script>alert(1)</script>Xin <b>chào</b> &amp; <img src=x onerror=alert(1)> hi<!-- ẩn -->')
    const joined = out.map((l) => l.text).join('\n')
    expect(joined).not.toMatch(/[<>]/)
    expect(joined).toContain('Xin chào & hi')
  })

  it('caps the number and length of lines', () => {
    const many = Array.from({ length: 200 }, (_, i) => `- dòng ${i}`).join('\n')
    expect(sanitizeNotes(many).length).toBeLessThanOrEqual(60)
    expect(sanitizeNotes('x'.repeat(2000))[0].text.length).toBeLessThanOrEqual(400)
  })

  it('handles empty / non-string input', () => {
    expect(sanitizeNotes('')).toEqual([])
    expect(sanitizeNotes(null)).toEqual([])
  })
})

describe('githubFailure', () => {
  const now = Date.UTC(2026, 11, 2, 10, 0, 0)

  it('detects the rate limit from headers and tells how long to wait', () => {
    const reset = String(Math.floor((now + 14 * 60_000) / 1000))
    const f = githubFailure({ status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }, now })
    expect(f.code).toBe('rate-limit')
    expect(f.retryAfterMin).toBe(14)
    expect(updateErrorMessage(f.code, f)).toMatch(/GitHub/)
    expect(updateErrorMessage(f.code, f)).toMatch(/14 phút/)
  })

  it('honours Retry-After on 429', () => {
    const f = githubFailure({ status: 429, headers: { 'retry-after': '120' }, now })
    expect(f).toMatchObject({ code: 'rate-limit', retryAfterMin: 2 })
  })

  it('a plain 403 without rate-limit headers is a generic http error', () => {
    expect(githubFailure({ status: 403, headers: {}, now }).code).toBe('http')
  })

  it('404 means no release, 5xx is http', () => {
    expect(githubFailure({ status: 404, headers: {}, now }).code).toBe('no-release')
    expect(githubFailure({ status: 502, headers: {}, now }).code).toBe('http')
  })
})

describe('updateErrorMessage', () => {
  it('has Vietnamese text for every code', () => {
    for (const code of ['offline', 'rate-limit', 'no-release', 'asset-missing', 'http', 'checksum', 'size', 'extract', 'not-writable', 'dev-build', 'cancelled', 'launch', 'unknown'] as const) {
      expect(updateErrorMessage(code, {}).length).toBeGreaterThan(10)
    }
    expect(updateErrorMessage('offline', {})).toMatch(/mạng/)
    expect(updateErrorMessage('not-writable', {})).toMatch(/tải/)
  })
})

describe('parseLatestYml', () => {
  const yml = `version: 0.2.0
files:
  - url: MTMix-Setup-0.2.0.exe
    sha512: abc123==
    size: 187235151
path: MTMix-Setup-0.2.0.exe
sha512: abc123==
releaseDate: '2026-12-01T10:27:27.467Z'
`
  it('reads sha512 and size of the named file', () => {
    expect(parseLatestYml(yml, 'MTMix-Setup-0.2.0.exe')).toEqual({ sha512: 'abc123==', size: 187235151 })
  })
  it('returns null for another file or junk', () => {
    expect(parseLatestYml(yml, 'other.exe')).toBeNull()
    expect(parseLatestYml('nonsense', 'MTMix-Setup-0.2.0.exe')).toBeNull()
  })
})
