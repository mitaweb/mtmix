/** Một khung đã giải mã (ImageBitmap / VideoFrame) kèm kích thước. */
export interface DecodedFrame {
  source: CanvasImageSource & TexImageSource
  w: number
  h: number
}

const VERTEX = 'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x+1.,1.-p.y)*.5;gl_Position=vec4(p,0,1);}'
const FRAGMENT = 'precision mediump float;varying vec2 u;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,u);}'

/**
 * Bề mặt giữ khung mới nhất của một luồng ảnh. Vẽ thẳng từng ảnh vào canvas 2D thì mỗi khung thành một texture riêng trong
 * bộ đệm GPU (30 ảnh Full HD/giây: ~1 GB). Ở đây mọi khung nạp đè lên cùng một texture WebGL nên bộ nhớ không tăng.
 * Không có WebGL hoặc context bị mất: tự chuyển sang canvas 2D.
 */
export class FrameSurface {
  private surface: HTMLCanvasElement | null = null
  private gl: WebGLRenderingContext | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private webglOk = true
  private filled = false

  constructor(private readonly makeCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')) {}

  /** Canvas chứa khung mới nhất; null khi chưa có khung. */
  get canvas(): HTMLCanvasElement | null {
    return this.filled ? this.surface : null
  }

  put(f: DecodedFrame): void {
    if (this.gl?.isContextLost()) {
      this.release()
      this.webglOk = false
    }
    if (!this.surface) this.init()
    const c = this.surface
    if (!c) return
    if (c.width !== f.w || c.height !== f.h) {
      c.width = f.w
      c.height = f.h
      this.gl?.viewport(0, 0, f.w, f.h)
    }
    const gl = this.gl
    if (gl) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.source)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    } else this.ctx?.drawImage(f.source, 0, 0, f.w, f.h)
    this.filled = true
  }

  /** Bỏ hình và trả bộ nhớ GPU. */
  clear(): void {
    this.release()
  }

  private release(): void {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.surface = null
    this.gl = null
    this.ctx = null
    this.filled = false
  }

  private init(): void {
    if (this.webglOk) {
      const c = this.makeCanvas()
      const gl = c.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true })
      if (gl) {
        setupQuad(gl)
        this.surface = c
        this.gl = gl
        return
      }
      this.webglOk = false
    }
    // Canvas đã xin context khác thì không đổi sang 2D được: dùng canvas mới.
    const c = this.makeCanvas()
    this.ctx = c.getContext('2d', { alpha: false })
    this.surface = c
  }
}

/** Một tam giác phủ kín khung, lấy màu từ texture duy nhất. */
function setupQuad(gl: WebGLRenderingContext): void {
  const program = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT]
  ] as const) {
    const sh = gl.createShader(type)
    if (!sh || !program) return
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    gl.attachShader(program, sh)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
}

/** Giải mã JPEG; ImageDecoder (WebCodecs) nhẹ hơn createImageBitmap vì giữ YUV, không đổi sang RGBA trên CPU. */
export async function decodeJpeg(jpeg: Uint8Array): Promise<DecodedFrame & { close(): void }> {
  if (typeof ImageDecoder !== 'undefined') {
    const dec = new ImageDecoder({ data: jpeg as BufferSource, type: 'image/jpeg' })
    try {
      const { image } = await dec.decode()
      return { source: image, w: image.displayWidth, h: image.displayHeight, close: () => image.close() }
    } finally {
      dec.close()
    }
  }
  const bmp = await createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' }))
  return { source: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() }
}
