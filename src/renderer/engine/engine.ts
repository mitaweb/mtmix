// Singleton engine: canvas Program/Preview nằm ngoài React (để phase 2 captureStream / output window
// lấy `programCanvas` mà không phụ thuộc UI). UI chỉ gắn canvas vào DOM.

import { useStore } from '../store/useStore'
import { startAudioRouter } from './audio/router'
import { Compositor } from './compositor'
import { startPlaybackRouter } from './playbackRouter'

export const programCanvas = document.createElement('canvas')
export const previewCanvas = document.createElement('canvas')

let compositor: Compositor | null = null
let unsubscribe: (() => void) | null = null
let stopAudio: (() => void) | null = null
let stopPlayback: (() => void) | null = null

export function getCompositor(): Compositor | null {
  return compositor
}

/** Dang ky callback sau moi frame Program; chua co compositor thi tra ve ham huy rong. */
export function onProgramFrame(cb: () => void): () => void {
  return compositor ? compositor.onProgramFrame(cb) : () => {}
}

/** Hình Program đang đứng yên (slide, ảnh, video dừng)? */
export function isProgramStill(): boolean {
  return compositor?.programStill ?? false
}

export function startEngine(): () => void {
  if (compositor) return stopEngine
  const c = new Compositor(programCanvas, previewCanvas, {
    getState: () => useStore.getState().production,
    dispatch: (a) => useStore.getState().dispatch(a),
    onFps: (fps) => useStore.getState().setFps(fps),
    isCapturing: () => {
      const { record, stream } = useStore.getState().outputs
      return record.status !== 'idle' || stream.status !== 'idle'
    }
  })
  compositor = c
  unsubscribe = useStore.subscribe((s, prev) => {
    if (s.production.inputs !== prev.production.inputs) c.syncInputs(s.production.inputs)
  })
  stopAudio = startAudioRouter((id) => c.getSource(id))
  stopPlayback = startPlaybackRouter()
  c.start()
  return stopEngine
}

export function stopEngine(): void {
  unsubscribe?.()
  unsubscribe = null
  stopAudio?.()
  stopAudio = null
  stopPlayback?.()
  stopPlayback = null
  compositor?.dispose()
  compositor = null
}
