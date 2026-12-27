import { describe, expect, it, vi } from 'vitest'
import { FrameSurface } from './frameSurface'

function fakeGl(lost = false) {
  return new Proxy({ isContextLost: () => lost, getExtension: () => null, texImage2D: vi.fn() } as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : vi.fn(() => ({})))
  })
}
function fakeCanvas(ctx: Record<string, unknown>) {
  return { width: 0, height: 0, getContext: vi.fn((k: string) => ctx[k] ?? null) } as unknown as HTMLCanvasElement
}
const img = (w: number, h: number) => ({ w, h, source: {} as CanvasImageSource & TexImageSource })

describe('FrameSurface', () => {
  it('nhiều khung dùng chung một canvas (không tạo ảnh mới trên GPU mỗi khung)', () => {
    const gl = fakeGl()
    const c = fakeCanvas({ webgl: gl })
    const make = vi.fn(() => c)
    const s = new FrameSurface(make)
    expect(s.canvas).toBeNull()
    s.put(img(1920, 1080))
    s.put(img(1920, 1080))
    expect(make).toHaveBeenCalledTimes(1)
    expect(s.canvas).toBe(c)
    expect([c.width, c.height]).toEqual([1920, 1080])
    expect(gl.texImage2D).toHaveBeenCalledTimes(2)
  })
  it('không có WebGL thì vẽ bằng 2D trên canvas khác', () => {
    const ctx2d = { drawImage: vi.fn() }
    const canvases = [fakeCanvas({}), fakeCanvas({ '2d': ctx2d })]
    const s = new FrameSurface(() => canvases.shift()!)
    s.put(img(1440, 1080))
    expect(ctx2d.drawImage).toHaveBeenCalledTimes(1)
    expect(s.canvas?.width).toBe(1440)
  })
  it('mất context WebGL giữa chừng thì chuyển sang 2D, không đứng hình', () => {
    let lost = false
    const gl = fakeGl()
    const live = new Proxy(gl, { get: (t, k) => (k === 'isContextLost' ? () => lost : t[k as string]) })
    const ctx2d = { drawImage: vi.fn() }
    const canvases = [fakeCanvas({ webgl: live }), fakeCanvas({ '2d': ctx2d })]
    const s = new FrameSurface(() => canvases.shift()!)
    s.put(img(1920, 1080))
    lost = true
    s.put(img(1920, 1080))
    expect(ctx2d.drawImage).toHaveBeenCalledTimes(1)
  })
  it('clear: không còn hình cũ', () => {
    const s = new FrameSurface(() => fakeCanvas({ webgl: fakeGl() }))
    s.put(img(10, 10))
    s.clear()
    expect(s.canvas).toBeNull()
  })
})
