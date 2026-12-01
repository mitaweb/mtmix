import { describe, expect, it } from 'vitest'
import { defaultBrowserInput, defaultPowerPointInput, defaultStreamInput } from '@shared/remoteInputs'
import { browserSurfaceKey, pptFileKey, streamConnectionKey } from './configKeys'

describe('configKeys', () => {
  it('stream: đổi tên/âm thanh không đổi khoá; đổi url/giao thức/khoá luồng thì đổi', () => {
    const a = defaultStreamInput('s')
    expect(streamConnectionKey({ ...a, name: 'khác', audio: { ...a.audio, gainDb: -6 } })).toBe(streamConnectionKey(a))
    expect(streamConnectionKey({ ...a, streamKey: 'x' })).not.toBe(streamConnectionKey(a))
    expect(streamConnectionKey({ ...a, protocol: 'srt' })).not.toBe(streamConnectionKey(a))
    expect(streamConnectionKey({ ...a, latencyMs: 500 })).not.toBe(streamConnectionKey(a))
  })
  it('browser: đổi css/fps không cần tạo lại; đổi url/kích thước/trong suốt thì cần', () => {
    const a = defaultBrowserInput('b')
    expect(browserSurfaceKey({ ...a, css: 'a{}', fps: 15 })).toBe(browserSurfaceKey(a))
    expect(browserSurfaceKey({ ...a, url: 'https://x' })).not.toBe(browserSurfaceKey(a))
    expect(browserSurfaceKey({ ...a, width: 1280 })).not.toBe(browserSurfaceKey(a))
    expect(browserSurfaceKey({ ...a, transparent: true })).not.toBe(browserSurfaceKey(a))
  })
  it('powerpoint: chỉ đường dẫn quyết định', () => {
    const a = defaultPowerPointInput('p')
    expect(pptFileKey({ ...a, slide: 4, fadeMs: 0 })).toBe(pptFileKey(a))
    expect(pptFileKey({ ...a, mode: 'static' })).not.toBe(pptFileKey(a))
    const { mode: _m, ...legacy } = a
    expect(pptFileKey(legacy)).toBe(pptFileKey(a)) // legacy file without mode = live
    expect(pptFileKey({ ...a, path: 'C:\\x.pptx' })).not.toBe(pptFileKey(a))
  })
})
