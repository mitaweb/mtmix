import { dbToGain, measureLevel, type Level } from './math'

export type AudioSource = MediaStream | HTMLMediaElement
export type MixerLevels = Record<string, Level>

/** Ramp length used when a channel fades in/out because of audio-follows-video. */
export const AFV_RAMP_SECONDS = 0.05
const FADER_SMOOTHING = 0.01 // setTargetAtTime time constant, avoids zipper noise
const FFT_SIZE = 2048

interface Channel {
  source: AudioNode
  /** Fader (dB) x mute x solo. */
  fader: GainNode
  /** Audio-follows-video gate: 1 when on air (or not following), 0 otherwise. */
  afv: GainNode
  analyser: AnalyserNode
  buffer: Float32Array<ArrayBuffer>
  db: number
  muted: boolean
  solo: boolean
  follows: boolean
}

/**
 * Shared-AudioContext mixer. Graph per channel:
 *   source -> fader -> afv -> analyser(post-fader meter) -> masterIn
 * Master: masterIn -> masterGain -> masterAnalyser -> [destination stream]
 *                                                  -> monitorGain -> speakers
 * No store dependency; the integrator feeds it.
 */
export class AudioMixer {
  readonly context: AudioContext
  /** Mixed program audio, for recording/streaming (feed to ProgramCapture). */
  readonly output: MediaStream

  private readonly destination: MediaStreamAudioDestinationNode
  private readonly masterIn: GainNode
  private readonly masterGain: GainNode
  private readonly masterAnalyser: AnalyserNode
  private readonly masterBuffer = new Float32Array(FFT_SIZE) as Float32Array<ArrayBuffer>
  private readonly monitorGain: GainNode
  private readonly channels = new Map<string, Channel>()
  /** MediaElementSourceNode can only be created once per element. */
  private readonly elementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()
  private masterDb = 0
  private masterMuted = false
  private onAir = new Set<string>()
  private disposed = false

  constructor(sampleRate = 48000) {
    this.context = new AudioContext({ sampleRate, latencyHint: 'interactive' })
    this.destination = this.context.createMediaStreamDestination()
    this.output = this.destination.stream

    this.masterIn = this.context.createGain()
    this.masterGain = this.context.createGain()
    this.masterAnalyser = this.makeAnalyser()
    this.monitorGain = this.context.createGain()
    this.monitorGain.gain.value = 0 // monitoring off by default (feedback risk)

    this.masterIn.connect(this.masterGain)
    this.masterGain.connect(this.masterAnalyser)
    this.masterAnalyser.connect(this.destination)
    this.masterAnalyser.connect(this.monitorGain)
    this.monitorGain.connect(this.context.destination)
  }

  /** Browsers start contexts suspended until a user gesture; call from a click handler. */
  resume(): Promise<void> {
    return this.context.state === 'running' ? Promise.resolve() : this.context.resume()
  }

  hasChannel(id: string): boolean {
    return this.channels.has(id)
  }

  addChannel(id: string, source: AudioSource): void {
    if (this.disposed) return
    this.removeChannel(id)
    const node = this.sourceNode(source)
    if (!node) return // e.g. MediaStream without audio tracks yet

    const fader = this.context.createGain()
    const afv = this.context.createGain()
    const analyser = this.makeAnalyser()
    node.connect(fader)
    fader.connect(afv)
    afv.connect(analyser)
    analyser.connect(this.masterIn)

    const ch: Channel = {
      source: node,
      fader,
      afv,
      analyser,
      buffer: new Float32Array(FFT_SIZE) as Float32Array<ArrayBuffer>,
      db: 0,
      muted: false,
      solo: false,
      follows: false
    }
    this.channels.set(id, ch)
    this.applyFader(ch, true)
    this.applyAfv(id, ch, true)
  }

  removeChannel(id: string): void {
    const ch = this.channels.get(id)
    if (!ch) return
    // Only disconnect our branch; the cached element source node stays reusable.
    ch.source.disconnect(ch.fader)
    ch.fader.disconnect()
    ch.afv.disconnect()
    ch.analyser.disconnect()
    this.channels.delete(id)
    this.refreshSolo()
  }

  setGain(id: string, db: number): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.db = db
    this.applyFader(ch)
  }

  setMute(id: string, muted: boolean): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.muted = muted
    this.applyFader(ch)
  }

  /** Solo: while any channel is soloed, non-soloed channels are silenced. */
  setSolo(id: string, solo: boolean): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.solo = solo
    this.refreshSolo()
  }

  setMasterGain(db: number): void {
    this.masterDb = db
    this.applyMaster()
  }

  setMasterMute(muted: boolean): void {
    this.masterMuted = muted
    this.applyMaster()
  }

  /** Listen to the program mix on the local speakers. Off by default. */
  setMonitor(on: boolean): void {
    this.ramp(this.monitorGain.gain, on ? 1 : 0, 0.02)
  }

  setAudioFollowsVideo(id: string, follows: boolean): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.follows = follows
    this.applyAfv(id, ch)
  }

  /** Ids of inputs currently on Program (and overlays, if the integrator wants). */
  setOnAir(idsOnProgram: string[]): void {
    this.onAir = new Set(idsOnProgram)
    for (const [id, ch] of this.channels) this.applyAfv(id, ch)
  }

  /** Meter snapshot (post-fader, pre-master per channel; post-master for 'master'). */
  getLevels(): MixerLevels {
    const out: MixerLevels = {}
    for (const [id, ch] of this.channels) out[id] = this.read(ch.analyser, ch.buffer)
    out.master = this.read(this.masterAnalyser, this.masterBuffer)
    return out
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const id of [...this.channels.keys()]) this.removeChannel(id)
    this.output.getTracks().forEach((t) => t.stop())
    void this.context.close()
  }

  // --- internals ---

  private makeAnalyser(): AnalyserNode {
    const a = this.context.createAnalyser()
    a.fftSize = FFT_SIZE
    a.smoothingTimeConstant = 0
    return a
  }

  private sourceNode(source: AudioSource): AudioNode | null {
    if (source instanceof HTMLMediaElement) {
      let node = this.elementSources.get(source)
      if (!node) {
        node = this.context.createMediaElementSource(source)
        this.elementSources.set(source, node)
      }
      return node
    }
    if (source.getAudioTracks().length === 0) return null
    return this.context.createMediaStreamSource(source)
  }

  private read(analyser: AnalyserNode, buffer: Float32Array<ArrayBuffer>): Level {
    analyser.getFloatTimeDomainData(buffer)
    return measureLevel(buffer)
  }

  private ramp(param: AudioParam, value: number, seconds: number): void {
    const now = this.context.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(value, now + seconds)
  }

  private anySolo(): boolean {
    for (const ch of this.channels.values()) if (ch.solo) return true
    return false
  }

  private refreshSolo(): void {
    for (const ch of this.channels.values()) this.applyFader(ch)
  }

  private applyFader(ch: Channel, immediate = false): void {
    const silenced = ch.muted || (this.anySolo() && !ch.solo)
    const g = silenced ? 0 : dbToGain(ch.db)
    if (immediate) ch.fader.gain.value = g
    else ch.fader.gain.setTargetAtTime(g, this.context.currentTime, FADER_SMOOTHING)
  }

  private applyMaster(): void {
    const g = this.masterMuted ? 0 : dbToGain(this.masterDb)
    this.masterGain.gain.setTargetAtTime(g, this.context.currentTime, FADER_SMOOTHING)
  }

  private applyAfv(id: string, ch: Channel, immediate = false): void {
    const target = !ch.follows || this.onAir.has(id) ? 1 : 0
    if (immediate) ch.afv.gain.value = target
    else this.ramp(ch.afv.gain, target, AFV_RAMP_SECONDS)
  }
}

