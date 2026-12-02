import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { toFileUrl } from '@shared/fileUrl'
import { handleFileRequest } from './fileProtocol'

let dir: string
let file: string
const data = Buffer.from('0123456789'.repeat(100)) // 1000 byte

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'mtmix-fp-'))
  file = join(dir, 'clip.mp4')
  writeFileSync(file, data)
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const get = (headers: Record<string, string> = {}, method = 'GET', path = file): Promise<Response> =>
  handleFileRequest(new Request(toFileUrl(path), { method, headers }))

describe('handleFileRequest', () => {
  it('no Range -> 200 with the whole file, mime and CORS', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Length')).toBe('1000')
    expect(res.headers.get('Content-Type')).toBe('video/mp4')
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(Buffer.from(await res.arrayBuffer()).equals(data)).toBe(true)
  })
  it('Range -> 206 with the exact slice', async () => {
    const res = await get({ Range: 'bytes=10-19' })
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 10-19/1000')
    expect(res.headers.get('Content-Length')).toBe('10')
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('0123456789')
  })
  it('open-ended Range streams to the end of the file', async () => {
    const res = await get({ Range: 'bytes=990-' })
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 990-999/1000')
    expect((await res.arrayBuffer()).byteLength).toBe(10)
  })
  it('unsatisfiable Range -> 416', async () => {
    const res = await get({ Range: 'bytes=5000-' })
    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */1000')
  })
  it('HEAD has headers but no body', async () => {
    const res = await get({}, 'HEAD')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Length')).toBe('1000')
    expect(res.body).toBeNull()
  })
  it('missing file -> 404', async () => {
    expect((await get({}, 'GET', join(dir, 'nope.mp4'))).status).toBe(404)
  })
})
