import { createWriteStream, promises as fs, type WriteStream } from 'node:fs'
import { join } from 'node:path'
import { LOG_KEEP_FILES, logsToDelete, perfLogName, shouldWriteLine } from '@shared/perf'

/** Ghi JSON lines vào perf-YYYYMMDD-HHmm.jsonl (mỗi lần mở app một file, giữ 10 file mới nhất, dừng ở ~20 MB). Mở file lười, ghi bất đồng bộ. */
export class PerfLogWriter {
  private stream: WriteStream | null = null
  private opening: Promise<void> | null = null
  private bytes = 0
  private queue: string[] = []
  private path = ''

  constructor(
    private readonly dir: string,
    private readonly startedAt: Date
  ) {}

  get filePath(): string {
    return this.path
  }

  write(type: string, obj: Record<string, unknown>): void {
    if (!shouldWriteLine(type, this.bytes)) return
    const line = JSON.stringify({ type, t: new Date().toISOString(), ...obj }) + '\n'
    this.bytes += line.length
    if (this.stream) {
      this.stream.write(line)
      return
    }
    this.queue.push(line)
    this.opening ??= this.open()
  }

  private async open(): Promise<void> {
    try {
      await fs.mkdir(this.dir, { recursive: true })
      const name = perfLogName(this.startedAt)
      this.path = join(this.dir, name)
      // Dọn trước khi tạo: giữ tối đa KEEP file kể cả file sắp tạo.
      const names = await fs.readdir(this.dir)
      const existing = names.includes(name) ? names : [...names, name]
      for (const old of logsToDelete(existing, LOG_KEEP_FILES)) await fs.unlink(join(this.dir, old)).catch(() => undefined)
      this.stream = createWriteStream(this.path, { flags: 'a' })
      this.stream.on('error', () => {
        this.stream = null
        this.bytes = Number.MAX_SAFE_INTEGER // lỗi đĩa: thôi ghi, không làm phiền app
      })
      for (const l of this.queue) this.stream.write(l)
    } catch {
      this.bytes = Number.MAX_SAFE_INTEGER
    }
    this.queue = []
  }

  async close(): Promise<void> {
    await this.opening
    await new Promise<void>((r) => (this.stream ? this.stream.end(r) : r()))
    this.stream = null
  }
}
