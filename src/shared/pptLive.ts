// Giao thức điều khiển PowerPoint trình chiếu thật (thuần: dùng chung main + preload + renderer).
// main <-> script PowerShell: mỗi lệnh / mỗi bản tin là một dòng JSON.

export type PptLiveStateKind = 'opening' | 'idle' | 'running' | 'paused' | 'black' | 'white' | 'done' | 'ended' | 'error'

const STATES: readonly PptLiveStateKind[] = ['opening', 'idle', 'running', 'paused', 'black', 'white', 'done', 'ended', 'error']
const ACTIVE: readonly PptLiveStateKind[] = ['running', 'paused', 'black', 'white', 'done']

export interface PptLiveState {
  id: string
  state: PptLiveStateKind
  /** Slide đang chiếu, bắt đầu từ 1 (0 = chưa chiếu). */
  slide: number
  count: number
  /** Bước animation hiện tại / tổng số bước (nhấp chuột) của slide. */
  clickIndex: number
  clickCount: number
  title: string
  /** HWND cửa sổ trình chiếu (0 = chưa có). */
  hwnd: number
  /** Ghi chú của người nói ở slide đang chiếu (chỉ có khi đang chiếu). */
  notes?: string
  /** Tiêu đề từng slide (theo thứ tự), đọc một lần khi mở tệp. */
  titles?: string[]
  error?: string
}

export type PptLiveCommand =
  | { cmd: 'start'; slide?: number }
  | { cmd: 'next' | 'previous' | 'first' | 'last' | 'black' | 'white' | 'resume' | 'end' | 'quit' | 'nudge' }
  | { cmd: 'goto'; n: number }

export type PptLiveMessage =
  | { kind: 'state'; state: PptLiveState }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'outline'; titles: string[] }
  /** Script đã chạy xong một lệnh điều hướng (cổng PptNavGate dùng để phát bước kế tiếp). */
  | { kind: 'ack' }

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** Đọc một dòng stdout của script. null nếu không phải bản tin hợp lệ (dòng rác của PowerShell…). */
export function parseLiveLine(line: string, id: string): PptLiveMessage | null {
  const t = line.trim()
  if (!t.startsWith('{')) return null
  let j: Record<string, unknown>
  try {
    j = JSON.parse(t) as Record<string, unknown>
  } catch {
    return null
  }
  if (j.event === 'error') return { kind: 'error', code: String(j.code ?? ''), message: String(j.message ?? '') }
  if (j.event === 'ack') return { kind: 'ack' }
  if (j.event === 'outline') return { kind: 'outline', titles: Array.isArray(j.titles) ? j.titles.map((t) => String(t ?? '')) : [] }
  if (j.event !== 'state') return null
  if (!STATES.includes(j.state as PptLiveStateKind)) return null
  return {
    kind: 'state',
    state: {
      id,
      state: j.state as PptLiveStateKind,
      slide: num(j.slide),
      count: num(j.count),
      clickIndex: num(j.clickIndex),
      clickCount: num(j.clickCount),
      title: typeof j.title === 'string' ? j.title : '',
      hwnd: num(j.hwnd),
      ...(typeof j.notes === 'string' && j.notes ? { notes: j.notes } : {})
    }
  }
}

const COMMANDS = ['start', 'next', 'previous', 'first', 'last', 'goto', 'black', 'white', 'resume', 'end', 'quit', 'nudge']

/** Dòng JSON (kèm xuống dòng) gửi vào stdin của script; null nếu lệnh không hợp lệ. */
export function encodeCommand(c: PptLiveCommand): string | null {
  if (!COMMANDS.includes(c.cmd)) return null
  if (c.cmd === 'goto') return JSON.stringify({ cmd: 'goto', n: Math.max(1, num(c.n)) }) + '\n'
  if (c.cmd === 'start') return JSON.stringify({ cmd: 'start', slide: Math.max(1, num(c.slide)) }) + '\n'
  return JSON.stringify({ cmd: c.cmd }) + '\n'
}

export const isShowActive = (s: PptLiveState | undefined): boolean => !!s && ACTIVE.includes(s.state)

/** Còn bước animation hoặc slide kế thì "Sau" có tác dụng (ở slide cuối, hết animation thì không: tránh nhảy ra màn "hết slide"). */
export function canNext(s: PptLiveState | undefined): boolean {
  if (!s || !isShowActive(s) || s.state === 'done') return false
  if (s.count > 0 && s.slide >= s.count) return s.clickIndex < s.clickCount
  return true
}

export function canPrev(s: PptLiveState | undefined): boolean {
  if (!s || !isShowActive(s)) return false
  return s.slide > 1 || s.clickIndex > 0
}

export function slideCounter(s: PptLiveState | undefined, fallbackCount = 0): string {
  const count = s && s.count > 0 ? s.count : fallbackCount
  const total = count > 0 ? String(count) : '–'
  return `${s && s.slide > 0 ? s.slide : '–'} / ${total}`
}

// ---------------------------------------------------------------- phím như clicker
export type PptKeyAction = 'next' | 'previous' | 'black'

/** PageDown/PageUp (clicker không dây), mũi tên trái/phải, B (màn đen). Space/Enter/số dành cho Cut/Fade/Preview. */
export function routePptKey(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey?: boolean }): PptKeyAction | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null
  switch (e.key) {
    case 'PageDown':
    case 'ArrowRight':
      return 'next'
    case 'PageUp':
    case 'ArrowLeft':
      return 'previous'
    case 'b':
    case 'B':
      return 'black'
    default:
      return null
  }
}

export function planKeyAction(a: PptKeyAction, s: PptLiveState | undefined): PptLiveCommand {
  const blank = s?.state === 'black' || s?.state === 'white'
  if (a === 'black') return { cmd: blank ? 'resume' : 'black' }
  if (blank) return { cmd: 'resume' }
  return { cmd: a }
}

/** Input PowerPoint live nhận phím: ưu tiên Program (nếu đang chiếu), sau đó Preview. */
export function pickPptTarget(
  inputs: ReadonlyArray<{ id: string; kind: string; mode?: string }>,
  programId: string | null,
  previewId: string | null,
  stateOf: (id: string) => PptLiveState | undefined
): string | null {
  for (const id of [programId, previewId]) {
    if (!id) continue
    const i = inputs.find((x) => x.id === id)
    if (i && i.kind === 'powerpoint' && i.mode !== 'static' && isShowActive(stateOf(id))) return id
  }
  return null
}

// ---------------------------------------------------------------- lỗi
export const NO_POWERPOINT_LIVE =
  'Máy này chưa cài Microsoft PowerPoint nên không trình chiếu trực tiếp được. Hãy chuyển sang chế độ "Ảnh tĩnh" hoặc xuất slide thành ảnh.'

export function liveErrorMessage(code: string, raw: string): string {
  switch (code) {
    case 'no-ppt':
      return NO_POWERPOINT_LIVE
    case 'not-found':
      return 'Không tìm thấy tệp PowerPoint (.pptx).'
    case 'protected':
      return 'Tệp đang mở ở chế độ Protected View (tệp tải từ Internet). Hãy chuột phải tệp > Properties > tích "Unblock", hoặc mở bằng PowerPoint và bấm Enable Editing rồi thử lại.'
    case 'run-failed':
      return `PowerPoint không bắt đầu được trình chiếu: ${raw.trim() || 'lỗi không rõ'}`
    default:
      if (/password|mật khẩu/i.test(raw)) return 'Tệp PowerPoint được bảo vệ bằng mật khẩu. Hãy bỏ mật khẩu rồi thử lại.'
      if (/being used by another process|đang được|locked|sharing violation/i.test(raw)) return 'Tệp đang được chương trình khác khoá (đang mở/ghi). Hãy đóng tệp ở chương trình đó rồi thử lại.'
      return `Lỗi PowerPoint: ${raw.trim() || 'lỗi không rõ'}`
  }
}
