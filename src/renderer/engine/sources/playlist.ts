export type Rng = () => number

/** Hoán vị 0..n-1; shuffle thì xáo (Fisher–Yates), `first` luôn đứng đầu nếu có. */
export function makeOrder(n: number, shuffle: boolean, rng: Rng = Math.random, first?: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i)
  if (shuffle) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(rng() * (i + 1)))
      const t = order[i]
      order[i] = order[j]
      order[j] = t
    }
  }
  if (first !== undefined && first >= 0 && first < n) {
    order.splice(order.indexOf(first), 1)
    order.unshift(first)
  }
  return order
}

export interface PlaylistOptions {
  loop: boolean
  shuffle: boolean
  rng?: Rng
}

/** Con trỏ danh sách phát. Mọi chỉ số trả ra là chỉ số mục (không phải vị trí trong thứ tự xáo). */
export class PlaylistCursor {
  private order: number[]
  private pos = 0
  private len: number
  private loop: boolean
  private shuffle: boolean
  private rng: Rng

  constructor(len: number, opts: PlaylistOptions, start = 0) {
    this.len = len
    this.loop = opts.loop
    this.shuffle = opts.shuffle
    this.rng = opts.rng ?? Math.random
    const first = len > 0 ? Math.min(Math.max(0, start), len - 1) : undefined
    this.order = makeOrder(len, this.shuffle, this.rng, first)
  }

  /** Mục hiện tại, -1 nếu danh sách rỗng. */
  get current(): number {
    return this.len === 0 ? -1 : this.order[this.pos]
  }

  get length(): number {
    return this.len
  }

  /** Sang mục kế. Hết danh sách: loop thì quay lại đầu (xáo lại nếu shuffle), không loop trả null và đứng yên. */
  next(): number | null {
    if (this.len === 0) return null
    if (this.pos + 1 < this.len) {
      this.pos++
      return this.current
    }
    if (!this.loop) return null
    const last = this.current
    this.order = makeOrder(this.len, this.shuffle, this.rng)
    if (this.shuffle && this.len > 1 && this.order[0] === last) {
      const t = this.order[0]
      this.order[0] = this.order[1]
      this.order[1] = t
    }
    this.pos = 0
    return this.current
  }

  /** Lùi một mục. Ở đầu: loop thì nhảy tới mục cuối, không thì null. */
  prev(): number | null {
    if (this.len === 0) return null
    if (this.pos > 0) {
      this.pos--
      return this.current
    }
    if (!this.loop) return null
    this.pos = this.len - 1
    return this.current
  }

  /** Nhảy tới mục `item`; mục đó được đặt vào vị trí hiện tại của thứ tự phát. */
  jump(item: number): boolean {
    if (!Number.isInteger(item) || item < 0 || item >= this.len) return false
    const at = this.order.indexOf(item)
    const t = this.order[this.pos]
    this.order[this.pos] = this.order[at]
    this.order[at] = t
    return true
  }

  setOptions(opts: { loop?: boolean; shuffle?: boolean }): void {
    if (opts.loop !== undefined) this.loop = opts.loop
    if (opts.shuffle !== undefined && opts.shuffle !== this.shuffle) {
      this.shuffle = opts.shuffle
      this.order = makeOrder(this.len, this.shuffle, this.rng, this.current >= 0 ? this.current : undefined)
      this.pos = 0
    }
  }

  /** Danh sách đổi độ dài (thêm/xoá tệp): giữ mục hiện tại nếu còn hợp lệ. */
  setLength(len: number): void {
    const cur = this.current
    this.len = len
    const first = len > 0 ? (cur >= 0 && cur < len ? cur : 0) : undefined
    this.order = makeOrder(len, this.shuffle, this.rng, first)
    this.pos = 0
  }
}
