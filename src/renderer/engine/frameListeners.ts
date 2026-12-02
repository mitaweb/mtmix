/** Danh sach callback goi sau moi frame Program (output window copy canvas theo nhip compositor). */
export class FrameListeners {
  private list: Array<() => void> = []

  get size(): number {
    return this.list.length
  }

  add(cb: () => void): () => void {
    this.list = [...this.list, cb]
    return () => {
      this.list = this.list.filter((x) => x !== cb)
    }
  }

  emit(): void {
    for (const cb of this.list) {
      try {
        cb()
      } catch {
        /* mot listener loi khong duoc chan ghi / stream / listener khac */
      }
    }
  }
}
