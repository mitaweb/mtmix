#!/usr/bin/env node
// Đăng bản phát hành lên GitHub Releases: node scripts/publish-release.mjs [--notes "..."] [--notes-file f.md] [--dry-run]
//
// Điều kiện: đã `npm run dist` (thư mục release/ có đủ tệp của đúng phiên bản trong package.json) và đặt biến môi
// trường GH_TOKEN (token có quyền Contents: write cho repo). Token không bao giờ được in ra.
// Quy trình: tạo release NHÁP -> tải lên đủ tệp -> chuyển thành bản chính thức (để app không thấy bản dở dang).
// Biến thử nghiệm: MTMIX_UPDATE_API (mặc định https://api.github.com), MTMIX_UPDATE_REPO (mặc định mitaweb/mtmix).

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEFAULT_REPO = 'mitaweb/mtmix'
const UA = 'MTMix-Release-Script'

/** Các tệp bắt buộc trong release/ cho một phiên bản. latest.yml để cuối cùng. */
export function releaseFiles(version) {
  return [`MTMix-${version}-win-x64.zip`, `MTMix-Setup-${version}.exe`, `MTMix-Setup-${version}.exe.blockmap`, 'latest.yml']
}

export function contentTypeFor(name) {
  if (name.endsWith('.zip')) return 'application/zip'
  if (name.endsWith('.exe')) return 'application/vnd.microsoft.portable-executable'
  if (name.endsWith('.yml')) return 'text/yaml'
  return 'application/octet-stream'
}

export function parseArgs(argv) {
  const out = { notes: null, notesFile: null, dryRun: false, help: false, errors: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') out.dryRun = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a === '--notes' || a === '--notes-file') {
      const v = argv[++i]
      if (v === undefined) out.errors.push(`${a} cần một giá trị`)
      else if (a === '--notes') out.notes = v
      else out.notesFile = v
    } else out.errors.push(`Tham số không hợp lệ: ${a}`)
  }
  return out
}

/** latest.yml phải nói đúng phiên bản đang phát hành (tránh đăng nhầm kết quả build cũ). */
export function latestYmlMatches(text, version) {
  const m = /^version:\s*['"]?([^\s'"]+)['"]?\s*$/m.exec(text)
  return m?.[1] === version
}

function fail(msg) {
  console.error(`LỖI: ${msg}`)
  process.exit(1)
}

function request(url, { method = 'GET', headers = {}, file = null, body = null }) {
  return new Promise((resolveReq, reject) => {
    const u = new URL(url)
    const lib = u.protocol === 'http:' ? httpRequest : httpsRequest
    const req = lib(u, { method, headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolveReq({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    if (file) createReadStream(file).on('error', reject).pipe(req)
    else req.end(body)
  })
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('Dùng: node scripts/publish-release.mjs [--notes "nội dung"] [--notes-file đường-dẫn.md] [--dry-run]\nMặc định đọc ghi chú từ RELEASE_NOTES.md. Cần biến môi trường GH_TOKEN (trừ khi --dry-run).')
    return
  }
  if (args.errors.length) fail(args.errors.join('; '))

  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  const tag = `v${version}`
  const repo = process.env.MTMIX_UPDATE_REPO || DEFAULT_REPO
  const base = (process.env.MTMIX_UPDATE_API || 'https://api.github.com').replace(/\/+$/, '')
  const releaseDir = join(ROOT, 'release')

  const files = releaseFiles(version).map((n) => join(releaseDir, n))
  const missing = files.filter((f) => !existsSync(f) || statSync(f).size === 0)
  if (missing.length) fail(`Thiếu tệp trong release/ (hãy chạy "npm run dist" cho phiên bản ${version}):\n  ${missing.map((f) => basename(f)).join('\n  ')}`)
  if (!latestYmlMatches(readFileSync(join(releaseDir, 'latest.yml'), 'utf8'), version)) {
    fail(`release/latest.yml không phải của phiên bản ${version}. Hãy chạy lại "npm run dist".`)
  }

  let notes = args.notes
  const notesPath = args.notesFile ? resolve(args.notesFile) : join(ROOT, 'RELEASE_NOTES.md')
  if (notes === null) {
    if (!existsSync(notesPath)) fail(`Chưa có ghi chú phát hành: tạo ${basename(notesPath)} hoặc dùng --notes "...".`)
    notes = readFileSync(notesPath, 'utf8')
  }
  if (!notes.trim()) fail('Ghi chú phát hành đang trống.')

  console.log(`Phát hành ${tag} lên ${repo}`)
  for (const f of files) console.log(`  - ${basename(f)} (${(statSync(f).size / 1048576).toFixed(1)} MB)`)
  if (args.dryRun) {
    console.log('--dry-run: không gọi GitHub. Mọi kiểm tra cục bộ đều đạt.')
    return
  }

  const token = process.env.GH_TOKEN
  if (!token) fail('Chưa đặt biến môi trường GH_TOKEN.')
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': UA
  }
  const call = async (method, path, json) => {
    const body = json ? JSON.stringify(json) : null
    const res = await request(`${base}/repos/${repo}${path}`, {
      method,
      headers: { ...headers, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}) },
      body
    })
    let data = null
    try {
      data = JSON.parse(res.text)
    } catch {
      /* không phải JSON */
    }
    return { status: res.status, data }
  }

  // Từ chối nếu tag đã có (dưới dạng release hoặc tag trần).
  const byTag = await call('GET', `/releases/tags/${tag}`)
  if (byTag.status === 200) fail(`Release ${tag} đã tồn tại. Hãy tăng version trong package.json.`)
  if (byTag.status !== 404) fail(`Không kiểm tra được release hiện có (HTTP ${byTag.status}${byTag.data?.message ? `: ${byTag.data.message}` : ''}).`)
  const ref = await call('GET', `/git/ref/tags/${tag}`)
  if (ref.status === 200) fail(`Tag ${tag} đã tồn tại trên GitHub. Hãy tăng version trong package.json.`)
  if (ref.status !== 404) fail(`Không kiểm tra được tag hiện có (HTTP ${ref.status}).`)

  const created = await call('POST', '/releases', { tag_name: tag, name: `MTMix ${version}`, body: notes, draft: true, prerelease: false })
  if (created.status !== 201 || !created.data?.id) fail(`Tạo release thất bại (HTTP ${created.status}${created.data?.message ? `: ${created.data.message}` : ''}).`)
  const id = created.data.id
  const uploadBase = String(created.data.upload_url).replace(/\{.*$/, '')

  try {
    for (const f of files) {
      const name = basename(f)
      process.stdout.write(`Đang tải lên ${name}… `)
      const res = await request(`${uploadBase}?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': contentTypeFor(name), 'Content-Length': statSync(f).size },
        file: f
      })
      if (res.status !== 201) throw new Error(`tải ${name} thất bại (HTTP ${res.status})`)
      console.log('xong')
    }
    const pub = await call('PATCH', `/releases/${id}`, { draft: false })
    if (pub.status !== 200) throw new Error(`không công bố được release (HTTP ${pub.status})`)
    console.log(`Đã phát hành: ${pub.data?.html_url ?? tag}`)
  } catch (e) {
    console.error(`LỖI: ${e instanceof Error ? e.message : e}`)
    const del = await call('DELETE', `/releases/${id}`).catch(() => ({ status: 0 }))
    console.error(del.status === 204 ? 'Đã xoá bản nháp dở dang; có thể chạy lại.' : `Không xoá được bản nháp (id ${id}); hãy xoá thủ công trên GitHub.`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => fail(e instanceof Error ? e.message : String(e)))
}
