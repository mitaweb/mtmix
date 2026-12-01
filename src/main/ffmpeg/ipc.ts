import { mkdirSync } from 'node:fs'
import { OUTPUT_IPC } from '../../shared/output'
import type { OutputSettings, OutputStartResult, OutputState } from '../../shared/output'
import { buildRecordArgs, buildRecordPath, buildStreamArgs } from './args'
import { locateFfmpeg } from './locate'
import { FfmpegSession } from './session'

/** Các phần tối thiểu của electron mà module cần (tránh import electron trực tiếp -> dễ test). */
export interface IpcMainLike {
  handle(channel: string, listener: (event: unknown, ...args: any[]) => unknown): void
  on(channel: string, listener: (event: unknown, ...args: any[]) => void): void
}
export interface WindowLike {
  isDestroyed(): boolean
  webContents: { send(channel: string, ...args: unknown[]): void }
}

const PROGRESS_THROTTLE_MS = 500

function toBytes(data: unknown): Uint8Array | null {
  if (data instanceof Uint8Array) return data
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return null
}

/** Đăng ký IPC ghi hình + stream. Hai phiên ffmpeg độc lập, có thể chạy cùng lúc. */
export function registerOutputIpc(
  ipcMain: IpcMainLike,
  getWindow: () => WindowLike | null,
  getSettings: () => OutputSettings
): void {
  const attach = (session: FfmpegSession, statusChannel: string): void => {
    let lastSent = 0
    let lastStatus = ''
    session.on('state', (s: OutputState) => {
      const t = Date.now()
      const changed = s.status !== lastStatus
      if (!changed && t - lastSent < PROGRESS_THROTTLE_MS) return
      lastSent = t
      lastStatus = s.status
      const win = getWindow()
      if (win && !win.isDestroyed()) win.webContents.send(statusChannel, s)
    })
  }

  let record: FfmpegSession | null = null
  let stream: FfmpegSession | null = null

  const begin = async (
    kind: 'record' | 'stream',
    statusChannel: string
  ): Promise<OutputStartResult> => {
    const current = kind === 'record' ? record : stream
    if (current?.active) return { ok: false, error: 'Đang chạy rồi.' }
    const settings = getSettings()
    try {
      let args: string[]
      let path: string | undefined
      let secret = ''
      if (kind === 'record') {
        mkdirSync(settings.record.folder, { recursive: true })
        path = buildRecordPath(settings.record.folder, settings.record.fileNamePattern, new Date())
        args = buildRecordArgs(path)
      } else {
        const s = settings.stream
        if (!s.url.trim()) throw new Error('Chưa nhập URL RTMP.')
        secret = s.key
        args = buildStreamArgs(s)
      }
      const ffmpegPath = await locateFfmpeg(settings.ffmpegPath)
      const session = new FfmpegSession({ ffmpegPath, secret })
      attach(session, statusChannel)
      if (kind === 'record') record = session
      else stream = session
      session.start(args)
      const st = session.getState()
      if (st.status === 'error') return { ok: false, error: st.error }
      return { ok: true, path }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  }

  const finish = async (session: FfmpegSession | null): Promise<OutputState> => {
    if (!session) return { status: 'idle', logTail: [] }
    await session.stop()
    return session.getState()
  }

  ipcMain.handle(OUTPUT_IPC.recordStart, () => begin('record', OUTPUT_IPC.recordStatus))
  ipcMain.handle(OUTPUT_IPC.streamStart, () => begin('stream', OUTPUT_IPC.streamStatus))
  ipcMain.handle(OUTPUT_IPC.recordStop, () => finish(record))
  ipcMain.handle(OUTPUT_IPC.streamStop, () => finish(stream))
  ipcMain.on(OUTPUT_IPC.recordChunk, (_e, data) => {
    const b = toBytes(data)
    if (b) record?.write(b)
  })
  ipcMain.on(OUTPUT_IPC.streamChunk, (_e, data) => {
    const b = toBytes(data)
    if (b) stream?.write(b)
  })
}
