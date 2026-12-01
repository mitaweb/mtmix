import { pickMimeType } from './pickMimeType'

export { pickMimeType, MIME_PREFERENCES } from './pickMimeType'

export interface ProgramCaptureOptions {
  fps?: number
  videoBitsPerSecond?: number
  audioBitsPerSecond?: number
  /** MediaRecorder timeslice in ms (default 250). */
  timesliceMs?: number
}

/**
 * Canvas + mixed audio -> MediaRecorder -> chunks of WebM bytes.
 *
 * Multiple consumers (record + stream): ONE INSTANCE PER CONSUMER. Each
 * instance owns its own captureStream and MediaRecorder, so start/stop are
 * fully independent and each consumer receives a complete WebM stream that
 * begins with its own init segment (a shared recorder fanning out could not
 * serve a consumer that joins late: ffmpeg would miss the EBML header).
 * Cost: video is encoded once per active consumer.
 */
export class ProgramCapture {
  readonly mimeType: string
  readonly stream: MediaStream
  private recorder: MediaRecorder | null = null
  private pending: Promise<void> = Promise.resolve()
  private readonly timesliceMs: number
  private readonly bitrates: { videoBitsPerSecond: number; audioBitsPerSecond: number }

  constructor(canvas: HTMLCanvasElement, audio: MediaStream | null, opts: ProgramCaptureOptions = {}) {
    const mime = pickMimeType((m) => MediaRecorder.isTypeSupported(m))
    if (!mime) throw new Error('Không có codec WebM nào được hỗ trợ để ghi hình')
    this.mimeType = mime
    this.timesliceMs = opts.timesliceMs ?? 250
    this.bitrates = {
      videoBitsPerSecond: opts.videoBitsPerSecond ?? 6_000_000,
      audioBitsPerSecond: opts.audioBitsPerSecond ?? 160_000
    }
    const video = canvas.captureStream(opts.fps ?? 30)
    this.stream = new MediaStream([...video.getVideoTracks(), ...(audio?.getAudioTracks() ?? [])])
  }

  get isRunning(): boolean {
    return this.recorder !== null && this.recorder.state !== 'inactive'
  }

  /** Starts recording; `onChunk` receives each ~250 ms slice in order. No-op if already running. */
  start(onChunk: (bytes: Uint8Array) => void): void {
    if (this.isRunning) return
    const rec = new MediaRecorder(this.stream, { mimeType: this.mimeType, ...this.bitrates })
    // Blob -> bytes is async but chunks must reach onChunk in order.
    let chain: Promise<void> = Promise.resolve()
    rec.ondataavailable = (e: BlobEvent) => {
      if (e.data.size === 0) return
      chain = chain.then(async () => onChunk(new Uint8Array(await e.data.arrayBuffer())))
    }
    this.pending = new Promise<void>((resolve) => {
      const done = () => void chain.then(resolve, resolve)
      rec.onstop = done
      rec.onerror = done
    })
    this.recorder = rec
    rec.start(this.timesliceMs)
  }

  /** Stops, flushes the last chunk, and resolves once every chunk has been delivered. */
  stop(): Promise<void> {
    const rec = this.recorder
    if (rec && rec.state !== 'inactive') rec.stop() // emits a final dataavailable, then stop
    this.recorder = null
    return this.pending
  }

  /** Stops (if running) and ends the video track. Never stops the mixer's audio tracks. */
  async dispose(): Promise<void> {
    await this.stop()
    for (const t of this.stream.getVideoTracks()) t.stop()
  }
}
