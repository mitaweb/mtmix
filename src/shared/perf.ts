// Nhật ký hiệu năng: logic thuần (tổng hợp theo giây, phát hiện giật, đoán nguyên nhân, đặt tên / dọn file log).
// Renderer đo, main ghi file; mọi phép tính nằm ở đây để kiểm thử được.

export const STALL_GAP_MS = 200
export const STALL_MIN_PROGRAM_FPS = 20
export const WARMUP_SAMPLES = 3
export const LOG_KEEP_FILES = 10
export const LOG_SOFT_CAP_BYTES = 20 * 1024 * 1024
export const LOG_HARD_CAP_BYTES = 24 * 1024 * 1024

export interface GapStats {
  count: number
  fps: number
  p95: number
  max: number
  over100: number
}

/** Thống kê khoảng cách giữa các frame (ms) trong một khoảng `elapsedMs`. */
export function summarizeGaps(gaps: readonly number[], elapsedMs: number): GapStats {
  if (gaps.length === 0) return { count: 0, fps: 0, p95: 0, max: 0, over100: 0 }
  const sorted = [...gaps].sort((a, b) => a - b)
  const rank = Math.max(1, Math.ceil(sorted.length * 0.95))
  let over100 = 0
  for (const g of gaps) if (g > 100) over100++
  return {
    count: gaps.length,
    fps: elapsedMs > 0 ? Math.round(((gaps.length * 1000) / elapsedMs) * 10) / 10 : 0,
    p95: Math.round(sorted[rank - 1] * 10) / 10,
    max: Math.round(sorted[sorted.length - 1] * 10) / 10,
    over100
  }
}

export interface InputsSummary {
  kinds: Record<string, number>
  videosPlaying: number
  /** Trạng thái PowerPoint live (running...) hoặc null nếu không có input PowerPoint live. */
  ppt: string | null
}

export function summarizeInputs(
  inputs: ReadonlyArray<{ id: string; kind: string; playing?: boolean; mode?: string }>,
  pptState: (id: string) => string | undefined
): InputsSummary {
  const kinds: Record<string, number> = {}
  let videosPlaying = 0
  let ppt: string | null = null
  for (const i of inputs) {
    kinds[i.kind] = (kinds[i.kind] ?? 0) + 1
    if ((i.kind === 'video' || i.kind === 'list') && i.playing === true) videosPlaying++
    if (i.kind === 'powerpoint' && i.mode === 'live') ppt = pptState(i.id) ?? ppt ?? 'idle'
  }
  return { kinds, videosPlaying, ppt }
}

/** Mẫu một giây do renderer đo. */
export interface RendererPerf {
  elapsedMs: number
  /** Cửa sổ chính đang hiện (rAF bị dừng khi thu nhỏ là bình thường). */
  visible: boolean
  raf: GapStats
  prog: GapStats
  /** Nhịp copy sang cửa sổ output (null nếu output đang đóng). */
  mirror: GapStats | null
  longTasks: { count: number; maxMs: number }
  heapMB: number
  outputDisplayId: number | null
  inputs: InputsSummary
}

export type StallReason = 'program-gap' | 'program-fps' | 'ui-gap' | 'long-task' | 'renderer-silent'

export interface StallVerdict {
  stalled: boolean
  newEpisode: boolean
  reasons: StallReason[]
  /** Chỉ cửa sổ giao diện tạm dừng vẽ (bị che / chuyển chương trình) trong khi Program vẫn đều: màn chiếu không bị ảnh hưởng. */
  uiPause: boolean
}

/** "Giật" = Program hở > 200 ms, hoặc nhịp Program < 20 fps trong cả giây, hoặc luồng giao diện treo (long task) >= 200 ms. */
export class StallDetector {
  private seen = 0
  private inStall = false

  update(r: RendererPerf | null): StallVerdict {
    const warm = this.seen++ < WARMUP_SAMPLES
    const reasons: StallReason[] = []
    if (!warm) {
      if (r === null) reasons.push('renderer-silent')
      else {
        if (r.prog.max > STALL_GAP_MS) reasons.push('program-gap')
        if (r.elapsedMs >= 500 && r.prog.fps < STALL_MIN_PROGRAM_FPS) reasons.push('program-fps')
        if (r.longTasks.maxMs >= STALL_GAP_MS) reasons.push('long-task')
      }
    }
    const stalled = reasons.length > 0
    // Giao diện khựng (rAF hở > 200 ms) mà Program vẫn đều: không phải giật hình chiếu, chỉ ghi nhận riêng.
    // (rAF bị Chromium hạ còn ~1 Hz khi cửa sổ bị che là bình thường: chỉ xét khi rAF đang chạy thật.)
    const uiPause = !warm && !stalled && r !== null && r.visible && r.raf.count >= 10 && r.raf.max > STALL_GAP_MS
    const newEpisode = stalled && !this.inStall
    this.inStall = stalled
    return { stalled, newEpisode, reasons, uiPause }
  }
}

export interface CauseContext {
  sysCpuPct: number | null
  onBattery: boolean | null
  outputHz: number | null
  gpuPct: number | null
  topProcs: ReadonlyArray<{ name: string; cpu: number }> | null
  freeMemPct: number | null
  longTaskMs: number
}

const OWN_PROCESS = /^(mtmix|electron)/i

/** Đoán nguyên nhân (tiếng Việt, ngắn) từ số liệu quanh lúc giật. */
export function describeCauses(c: CauseContext): string[] {
  const out: string[] = []
  if (c.sysCpuPct !== null && c.sysCpuPct >= 85) {
    const heavy = (c.topProcs ?? []).filter((p) => !OWN_PROCESS.test(p.name) && p.cpu >= 5).slice(0, 3)
    out.push(`CPU tổng ${Math.round(c.sysCpuPct)}%` + (heavy.length ? ` - tiến trình nặng: ${heavy.map((p) => p.name).join(', ')}` : ''))
  } else {
    const heavy = (c.topProcs ?? []).filter((p) => !OWN_PROCESS.test(p.name) && p.cpu >= 15).slice(0, 3)
    if (heavy.length) out.push(`Tiến trình nặng: ${heavy.map((p) => `${p.name} ${Math.round(p.cpu)}%`).join(', ')}`)
  }
  if (c.onBattery === true) out.push('Đang chạy pin')
  if (c.outputHz !== null && c.outputHz > 0 && c.outputHz < 50) out.push(`Màn hình 2: ${Math.round(c.outputHz)} Hz`)
  if (c.gpuPct !== null && c.gpuPct >= 90) out.push(`GPU ${Math.round(c.gpuPct)}%`)
  if (c.freeMemPct !== null && c.freeMemPct < 10) out.push(`RAM trống chỉ ${Math.round(c.freeMemPct)}%`)
  if (c.longTaskMs >= STALL_GAP_MS) out.push(`Luồng giao diện treo ${Math.round(c.longTaskMs)} ms`)
  return out.length ? out : ['Chưa rõ nguyên nhân']
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0')

export function perfLogName(d: Date): string {
  return `perf-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.jsonl`
}

const LOG_RE = /^perf-\d{8}-\d{4}(?:-\d+)?\.jsonl$/

/** File log cũ cần xoá để chỉ giữ `keep` file mới nhất (chỉ xét tên perf-*.jsonl). */
export function logsToDelete(names: readonly string[], keep: number = LOG_KEEP_FILES): string[] {
  const logs = names.filter((n) => LOG_RE.test(n)).sort()
  return logs.slice(0, Math.max(0, logs.length - keep))
}

/** Quá 20 MB thì thôi ghi dòng theo giây (vẫn ghi sự kiện giật tới 24 MB). */
export function shouldWriteLine(type: string, bytesWritten: number): boolean {
  if (bytesWritten >= LOG_HARD_CAP_BYTES) return false
  return type === 'sec' ? bytesWritten < LOG_SOFT_CAP_BYTES : true
}

export interface CaptureResult {
  top: Array<{ name: string; cpu: number }>
  gpu: { maxPct: number; engines: Array<{ engine: string; pct: number }> }
}

const EMPTY_CAPTURE: CaptureResult = { top: [], gpu: { maxPct: 0, engines: [] } }

/** Đọc JSON từ script PowerShell chụp tiến trình nặng + GPU. p: [tên, pid, %CPU một nhân]; g: [tên engine, %]. */
export function parseCapture(stdout: string, cores: number, topN = 8): CaptureResult {
  let j: { p?: unknown; g?: unknown }
  try {
    j = JSON.parse(stdout.trim()) as { p?: unknown; g?: unknown }
  } catch {
    return EMPTY_CAPTURE
  }
  const byName = new Map<string, number>()
  for (const row of Array.isArray(j.p) ? j.p : []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || typeof row[2] !== 'number') continue
    const name = row[0].replace(/#\d+$/, '')
    byName.set(name, (byName.get(name) ?? 0) + row[2] / Math.max(1, cores))
  }
  const top = [...byName.entries()]
    .map(([name, cpu]) => ({ name, cpu: Math.round(cpu * 10) / 10 }))
    .sort((a, b) => b.cpu - a.cpu)
    .slice(0, topN)
  // GPU: cộng mọi tiến trình trên cùng một engine vật lý, rồi lấy engine bận nhất của mỗi loại.
  const perEngine = new Map<string, { type: string; sum: number }>()
  for (const row of Array.isArray(j.g) ? j.g : []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || typeof row[1] !== 'number') continue
    const m = /phys_(\d+)_eng_(\d+)_engtype_(.+)$/.exec(row[0])
    if (!m) continue
    const key = `${m[1]}:${m[2]}`
    const cur = perEngine.get(key) ?? { type: m[3], sum: 0 }
    cur.sum += row[1]
    perEngine.set(key, cur)
  }
  const byType = new Map<string, number>()
  for (const { type, sum } of perEngine.values()) byType.set(type, Math.max(byType.get(type) ?? 0, sum))
  const engines = [...byType.entries()]
    .map(([engine, pct]) => ({ engine, pct: Math.round(pct * 10) / 10 }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4)
  return { top, gpu: { maxPct: engines[0]?.pct ?? 0, engines } }
}

export interface StallEpisode {
  at: number
  causes: string[]
}

/** Gộp sự kiện giật từ main vào danh sách (lần mới -> thêm; bổ sung nguyên nhân -> sửa lần cuối). Giữ tối đa 50. */
export function applyStallEvent(list: readonly StallEpisode[], e: { at: number; isNew: boolean; causes: string[] }): StallEpisode[] {
  if (e.isNew) return [...list, { at: e.at, causes: e.causes }].slice(-50)
  if (list.length === 0) return [...list]
  return [...list.slice(0, -1), { ...list[list.length - 1], causes: e.causes }]
}

/** Số lần giật trong `windowMs` gần nhất và lần cuối cùng (cho huy hiệu thanh trạng thái). */
export function recentStalls(list: readonly StallEpisode[], now: number, windowMs = 60_000): { count: number; last: StallEpisode | null } {
  const recent = list.filter((s) => now - s.at <= windowMs)
  return { count: recent.length, last: recent[recent.length - 1] ?? null }
}

/** Số liệu tải mỗi giây cho thanh trạng thái (CPU theo % toàn máy, như Task Manager). */
export interface PerfLoad {
  appCpu: number
  sysCpu: number | null
  appMemMB: number
  freeMB: number
  totalMB: number
}

export function formatLoad(l: PerfLoad): { appCpu: string; sysCpu: string; appMem: string; sysMem: string; sysMemPct: number } {
  const gb = (mb: number): string => (mb / 1024).toFixed(1)
  const used = Math.max(0, l.totalMB - l.freeMB)
  return {
    appCpu: `${Math.round(l.appCpu)}%`,
    sysCpu: l.sysCpu === null ? '–' : `${Math.round(l.sysCpu)}%`,
    appMem: `${gb(l.appMemMB)} GB`,
    sysMem: `${gb(used)}/${gb(l.totalMB)} GB`,
    sysMemPct: l.totalMB > 0 ? Math.round((used / l.totalMB) * 100) : 0
  }
}
