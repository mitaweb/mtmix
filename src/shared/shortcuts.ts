// Mô hình phím tắt (thuần: dùng chung main + renderer). Không phụ thuộc DOM / Electron.
// Phím được chuẩn hoá thành chuỗi accelerator, vd "Ctrl+Shift+F1", "Numpad3", "PageDown".

export type Target = 'Program' | 'Preview' | 'Input'

export type ActionId =
  | 'cut' | 'fade' | 'wipe' | 'slide' | 'zoom' | 'transitionDefault' | 'tbarZero' | 'tbarFull'
  | 'previewN' | 'cutN' | 'fadeN' | 'previewInput' | 'cutInput' | 'fadeInput'
  | 'overlayToggle' | 'overlayOn' | 'overlayOff' | 'overlayInputToggle' | 'overlayInputOn' | 'overlayInputOff'
  | `media${'Play' | 'Pause' | 'Toggle' | 'Restart'}${Target}`
  | `media${'Forward' | 'Back'}${Target}`
  | `playlist${'Next' | 'Prev'}${Target}`
  | 'pptNext' | 'pptPrev' | 'pptFirst' | 'pptLast' | 'pptBlack'
  | 'masterMuteToggle' | 'masterMute' | 'masterUnmute' | 'inputMuteToggle' | 'inputMute' | 'inputUnmute' | 'masterVolUp' | 'masterVolDown'
  | 'recordStart' | 'recordStop' | 'recordToggle' | 'streamStart' | 'streamStop' | 'streamToggle' | 'outputOpen' | 'outputClose'
  | 'save' | 'saveAs' | 'open' | 'tabNext' | 'tabPrev' | 'openSettings'

export interface Binding {
  id: string
  /** Chuỗi phím đã chuẩn hoá. */
  keys: string
  action: ActionId
  /** Id input cho các chức năng gắn với input cụ thể (sống sót khi đổi thứ tự). */
  inputRef?: string
  /** Giá trị phụ: số thứ tự input, kênh overlay, bước dB... */
  value?: number
  /** Đăng ký bằng globalShortcut: hoạt động cả khi MTMix không được chọn. */
  global?: boolean
}

export type ActionGroup =
  | 'Chuyển cảnh'
  | 'Preview / Program'
  | 'Overlay'
  | 'Phát media'
  | 'PowerPoint'
  | 'Âm thanh'
  | 'Ghi / Stream / Output'
  | 'Dự án / giao diện'

export const ACTION_GROUPS: readonly ActionGroup[] = [
  'Chuyển cảnh',
  'Preview / Program',
  'Overlay',
  'Phát media',
  'PowerPoint',
  'Âm thanh',
  'Ghi / Stream / Output',
  'Dự án / giao diện'
]

export interface ValueSpec {
  label: string
  min: number
  max: number
  def: number
}

export interface ActionDef {
  id: ActionId
  label: string
  group: ActionGroup
  /** Cần chọn một input cụ thể. */
  input?: boolean
  value?: ValueSpec
  /** Mẫu mô tả đầy đủ: {input}, {value}. */
  tpl?: string
}

const INPUT_NO: ValueSpec = { label: 'Số thứ tự input', min: 1, max: 99, def: 1 }
const CHANNEL: ValueSpec = { label: 'Kênh overlay', min: 1, max: 4, def: 1 }
const SECONDS: ValueSpec = { label: 'Số giây', min: 1, max: 600, def: 10 }
const DB_STEP: ValueSpec = { label: 'Bước (dB)', min: 1, max: 12, def: 3 }

const defs: ActionDef[] = []
const add = (id: ActionId, group: ActionGroup, label: string, extra: Partial<ActionDef> = {}): void => {
  defs.push({ id, group, label, ...extra })
}

{
  const g = 'Chuyển cảnh'
  add('cut', g, 'Cut (Preview sang Program ngay)')
  add('fade', g, 'Fade')
  add('wipe', g, 'Wipe')
  add('slide', g, 'Slide')
  add('zoom', g, 'Zoom')
  add('transitionDefault', g, 'Chuyển cảnh mặc định (loại dùng gần nhất)')
  add('tbarZero', g, 'T-bar về 0 (huỷ chuyển cảnh kéo tay)')
  add('tbarFull', g, 'T-bar về 100 (hoàn tất chuyển cảnh)')
}
{
  const g = 'Preview / Program'
  add('previewN', g, 'Đưa input số N vào Preview', { value: INPUT_NO, tpl: 'Đưa input số {value} vào Preview' })
  add('cutN', g, 'Cut thẳng input số N lên Program', { value: INPUT_NO, tpl: 'Cut thẳng input số {value} lên Program' })
  add('fadeN', g, 'Fade input số N lên Program', { value: INPUT_NO, tpl: 'Fade input số {value} lên Program' })
  add('previewInput', g, 'Đưa input cụ thể vào Preview', { input: true, tpl: 'Đưa input “{input}” vào Preview' })
  add('cutInput', g, 'Cut thẳng input cụ thể lên Program', { input: true, tpl: 'Cut thẳng input “{input}” lên Program' })
  add('fadeInput', g, 'Fade input cụ thể lên Program', { input: true, tpl: 'Fade input “{input}” lên Program' })
}
{
  const g = 'Overlay'
  add('overlayToggle', g, 'Bật/tắt overlay', { value: CHANNEL, tpl: 'Bật/tắt Overlay {value}' })
  add('overlayOn', g, 'Bật overlay', { value: CHANNEL, tpl: 'Bật Overlay {value}' })
  add('overlayOff', g, 'Tắt overlay', { value: CHANNEL, tpl: 'Tắt Overlay {value}' })
  add('overlayInputToggle', g, 'Bật/tắt input cụ thể trên overlay', { input: true, value: CHANNEL, tpl: 'Bật/tắt input “{input}” trên Overlay {value}' })
  add('overlayInputOn', g, 'Bật input cụ thể trên overlay', { input: true, value: CHANNEL, tpl: 'Bật input “{input}” trên Overlay {value}' })
  add('overlayInputOff', g, 'Tắt input cụ thể khỏi overlay', { input: true, value: CHANNEL, tpl: 'Tắt input “{input}” khỏi Overlay {value}' })
}
{
  const g = 'Phát media'
  const where: Record<Target, string> = { Program: 'đang ở Program', Preview: 'đang ở Preview', Input: 'cụ thể' }
  const verbs: [string, string][] = [
    ['Play', 'Phát'],
    ['Pause', 'Tạm dừng'],
    ['Toggle', 'Phát / tạm dừng'],
    ['Restart', 'Phát lại từ đầu']
  ]
  for (const t of ['Program', 'Preview', 'Input'] as const) {
    for (const [v, text] of verbs) {
      add(`media${v}${t}` as ActionId, g, `${text} input ${where[t]}`, t === 'Input' ? { input: true, tpl: `${text} input “{input}”` } : {})
    }
  }
  for (const t of ['Program', 'Preview', 'Input'] as const) {
    add(`mediaForward${t}` as ActionId, g, `Tua tới N giây input ${where[t]}`, {
      value: SECONDS,
      ...(t === 'Input' ? { input: true, tpl: 'Tua tới {value} giây input “{input}”' } : { tpl: `Tua tới {value} giây input ${where[t]}` })
    })
    add(`mediaBack${t}` as ActionId, g, `Tua lùi N giây input ${where[t]}`, {
      value: SECONDS,
      ...(t === 'Input' ? { input: true, tpl: 'Tua lùi {value} giây input “{input}”' } : { tpl: `Tua lùi {value} giây input ${where[t]}` })
    })
  }
  for (const t of ['Program', 'Preview', 'Input'] as const) {
    add(`playlistNext${t}` as ActionId, g, `Bài tiếp theo (danh sách phát) ${where[t]}`, t === 'Input' ? { input: true, tpl: 'Bài tiếp theo của “{input}”' } : {})
    add(`playlistPrev${t}` as ActionId, g, `Bài trước (danh sách phát) ${where[t]}`, t === 'Input' ? { input: true, tpl: 'Bài trước của “{input}”' } : {})
  }
}
{
  const g = 'PowerPoint'
  add('pptNext', g, 'Slide / hiệu ứng sau')
  add('pptPrev', g, 'Slide / hiệu ứng trước')
  add('pptFirst', g, 'Về slide đầu')
  add('pptLast', g, 'Tới slide cuối')
  add('pptBlack', g, 'Màn đen (bật/tắt)')
}
{
  const g = 'Âm thanh'
  add('masterMuteToggle', g, 'Tắt/bật tiếng tổng')
  add('masterMute', g, 'Tắt tiếng tổng')
  add('masterUnmute', g, 'Bật tiếng tổng')
  add('inputMuteToggle', g, 'Tắt/bật tiếng input cụ thể', { input: true, tpl: 'Tắt/bật tiếng input “{input}”' })
  add('inputMute', g, 'Tắt tiếng input cụ thể', { input: true, tpl: 'Tắt tiếng input “{input}”' })
  add('inputUnmute', g, 'Bật tiếng input cụ thể', { input: true, tpl: 'Bật tiếng input “{input}”' })
  add('masterVolUp', g, 'Tăng âm lượng tổng', { value: DB_STEP, tpl: 'Tăng âm lượng tổng {value} dB' })
  add('masterVolDown', g, 'Giảm âm lượng tổng', { value: DB_STEP, tpl: 'Giảm âm lượng tổng {value} dB' })
}
{
  const g = 'Ghi / Stream / Output'
  add('recordStart', g, 'Bắt đầu ghi')
  add('recordStop', g, 'Dừng ghi')
  add('recordToggle', g, 'Bắt đầu / dừng ghi')
  add('streamStart', g, 'Bắt đầu stream')
  add('streamStop', g, 'Dừng stream')
  add('streamToggle', g, 'Bắt đầu / dừng stream')
  add('outputOpen', g, 'Mở cửa sổ Output')
  add('outputClose', g, 'Đóng cửa sổ Output')
}
{
  const g = 'Dự án / giao diện'
  add('save', g, 'Lưu dự án')
  add('saveAs', g, 'Lưu dự án thành…')
  add('open', g, 'Mở dự án…')
  add('tabNext', g, 'Tab input kế tiếp')
  add('tabPrev', g, 'Tab input trước đó')
  add('openSettings', g, 'Mở Cài đặt')
}

export const ACTIONS: readonly ActionDef[] = defs
export const ACTION_BY_ID = Object.fromEntries(defs.map((d) => [d.id, d])) as Record<ActionId, ActionDef>

// ---------------------------------------------------------------- tên phím

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const
type Mod = (typeof MODS)[number]

const PUNCT: Record<string, string> = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';',
  Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`'
}
const NAMED: Record<string, string> = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc',
  Pause: 'Pause', PrintScreen: 'PrintScreen', ScrollLock: 'ScrollLock',
  NumpadEnter: 'NumpadEnter', NumpadAdd: 'NumpadAdd', NumpadSubtract: 'NumpadSubtract',
  NumpadMultiply: 'NumpadMultiply', NumpadDivide: 'NumpadDivide', NumpadDecimal: 'NumpadDecimal',
  MediaPlayPause: 'MediaPlayPause', MediaStop: 'MediaStop', MediaTrackNext: 'MediaTrackNext', MediaTrackPrevious: 'MediaTrackPrevious'
}

/** Mọi tên phím hợp lệ (không gồm phím bổ trợ), dùng để chuẩn hoá chuỗi gõ tay / import. */
const KEY_CANON: Map<string, string> = (() => {
  const m = new Map<string, string>()
  const put = (k: string): void => void m.set(k.toLowerCase(), k)
  for (let c = 65; c <= 90; c++) put(String.fromCharCode(c))
  for (let n = 0; n <= 9; n++) {
    put(String(n))
    put(`Numpad${n}`)
  }
  for (let n = 1; n <= 24; n++) put(`F${n}`)
  for (const v of Object.values(NAMED)) put(v)
  for (const v of Object.values(PUNCT)) put(v)
  m.set('escape', 'Esc')
  m.set('return', 'Enter')
  m.set('arrowup', 'Up')
  m.set('arrowdown', 'Down')
  m.set('arrowleft', 'Left')
  m.set('arrowright', 'Right')
  m.set('del', 'Delete')
  m.set('ins', 'Insert')
  m.set('pgup', 'PageUp')
  m.set('pgdn', 'PageDown')
  return m
})()

const MOD_ALIAS: Record<string, Mod> = {
  ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', option: 'Alt', shift: 'Shift', meta: 'Meta', win: 'Meta', cmd: 'Meta', super: 'Meta'
}

function codeToKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^Numpad[0-9]$/.test(code)) return code
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code
  if (code in NAMED) return NAMED[code]
  if (code in PUNCT) return PUNCT[code]
  return null
}

export interface KeyEventLike {
  code: string
  key: string
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
}

const join = (mods: Iterable<Mod>, key: string): string => [...MODS.filter((m) => new Set(mods).has(m)), key].join('+')

/** KeyboardEvent -> chuỗi phím. null nếu chỉ là phím bổ trợ / không nhận ra. Dùng `code` nên không phụ thuộc bố cục bàn phím. */
export function eventToKeys(e: KeyEventLike): string | null {
  if (/^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/.test(e.code) || ['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph'].includes(e.key)) return null
  let key = codeToKey(e.code)
  if (!key && e.key.length === 1 && /[a-z0-9]/i.test(e.key)) key = e.key.toUpperCase()
  if (!key) return null
  const mods: Mod[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push('Meta')
  return join(mods, key)
}

/** "shift+ctrl+f1" -> "Ctrl+Shift+F1". null nếu không hợp lệ. */
export function normalizeKeys(input: string): string | null {
  const parts = input.split('+').map((p) => p.trim())
  if (parts.length === 0 || parts.some((p) => p === '')) return null
  const key = KEY_CANON.get(parts[parts.length - 1].toLowerCase())
  if (!key) return null
  const mods = new Set<Mod>()
  for (const p of parts.slice(0, -1)) {
    const m = MOD_ALIAS[p.toLowerCase()]
    if (!m) return null
    mods.add(m)
  }
  return join(mods, key)
}

function split(keys: string): { mods: Set<string>; key: string } {
  const parts = keys.split('+')
  return { key: parts[parts.length - 1], mods: new Set(parts.slice(0, -1)) }
}

const KEY_LABEL: Record<string, string> = {
  Left: '←', Right: '→', Up: '↑', Down: '↓', PageUp: 'Page Up', PageDown: 'Page Down', Esc: 'Esc',
  NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷',
  NumpadDecimal: 'Num .', MediaPlayPause: 'Media Play/Pause', MediaStop: 'Media Stop', MediaTrackNext: 'Media Next', MediaTrackPrevious: 'Media Prev',
  PrintScreen: 'Print Screen', ScrollLock: 'Scroll Lock'
}

/** Các phần hiển thị (mỗi phần một "keycap"). */
export function formatKeyParts(keys: string): string[] {
  const { mods, key } = split(keys)
  const out: string[] = MODS.filter((m) => mods.has(m)).map((m) => (m === 'Meta' ? 'Win' : m))
  out.push(/^Numpad\d$/.test(key) ? `Num ${key.slice(6)}` : (KEY_LABEL[key] ?? key))
  return out
}

export const formatKeys = (keys: string): string => formatKeyParts(keys).join('+')

// ---------------------------------------------------------------- phím hệ thống / toàn cục

const RESERVED = new Set(['Alt+F4', 'Ctrl+W', 'Ctrl+Q', 'Ctrl+Alt+Delete', 'Ctrl+Shift+Esc', 'Alt+Tab', 'Alt+Esc', 'Ctrl+Esc', 'F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+Shift+I', 'F11'])

/** Phím dành cho hệ thống / cửa sổ: không bao giờ gán (kể cả mọi tổ hợp có phím Windows). */
export function isReservedKeys(keys: string): boolean {
  return split(keys).mods.has('Meta') || RESERVED.has(keys)
}

const MEDIA_ACCEL: Record<string, string> = {
  MediaPlayPause: 'MediaPlayPause', MediaStop: 'MediaStop', MediaTrackNext: 'MediaNextTrack', MediaTrackPrevious: 'MediaPreviousTrack'
}
const NUM_ACCEL: Record<string, string> = {
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec'
}

/** Chuỗi phím -> accelerator của Electron globalShortcut; null nếu Electron không đăng ký được. */
export function toElectronAccelerator(keys: string): string | null {
  const { mods, key } = split(keys)
  let k: string
  if (key === 'NumpadEnter') return null
  if (/^Numpad\d$/.test(key)) k = `num${key.slice(6)}`
  else if (key in NUM_ACCEL) k = NUM_ACCEL[key]
  else if (key in MEDIA_ACCEL) k = MEDIA_ACCEL[key]
  else if (key === 'Enter') k = 'Return'
  else k = key
  const m = MODS.filter((x) => mods.has(x)).map((x) => (x === 'Meta' ? 'Super' : x))
  return [...m, k].join('+')
}

/** Cho phép đăng ký toàn cục: cần Ctrl/Alt, hoặc là phím F / PageUp / PageDown / media / Numpad (không cướp gõ chữ ở app khác). */
export function isGlobalAllowed(keys: string): boolean {
  if (isReservedKeys(keys) || toElectronAccelerator(keys) === null) return false
  const { mods, key } = split(keys)
  if (mods.has('Ctrl') || mods.has('Alt')) return true
  return /^F\d+$/.test(key) || key === 'PageUp' || key === 'PageDown' || key.startsWith('Numpad') || key.startsWith('Media')
}

// ---------------------------------------------------------------- khớp phím / điều kiện kích hoạt

export const matchBindings = (bindings: readonly Binding[], keys: string): Binding[] => bindings.filter((b) => b.keys === keys)

const EDIT_KEYS = new Set(['A', 'C', 'V', 'X', 'Z', 'Y', 'Backspace', 'Delete', 'Left', 'Right', 'Up', 'Down', 'Home', 'End', 'Insert'])
const MODAL_OK: ReadonlySet<ActionId> = new Set<ActionId>(['save', 'saveAs', 'open'])

export interface TriggerContext {
  /** Đang gõ trong input / textarea / select / contenteditable. */
  typing: boolean
  /** Đang mở hộp thoại (Cài đặt / thuộc tính input). */
  modalOpen: boolean
}

/** Phím tắt cục bộ có được phép chạy ở ngữ cảnh này không (phím toàn cục bỏ qua kiểm tra này). */
export function canTriggerLocally(b: Binding, ctx: TriggerContext): boolean {
  const { mods, key } = split(b.keys)
  const cmd = mods.has('Ctrl') || mods.has('Alt') || mods.has('Meta')
  if (ctx.modalOpen && !(MODAL_OK.has(b.action) && cmd)) return false
  if (ctx.typing) {
    if (b.keys === 'Esc') return true
    if (!cmd) return false
    const onlyCtrlShift = [...mods].every((m) => m === 'Ctrl' || m === 'Shift')
    if (onlyCtrlShift && mods.has('Ctrl') && EDIT_KEYS.has(key)) return false
  }
  return true
}

// ---------------------------------------------------------------- hợp lệ / mô tả

export function bindingProblem(b: Binding): string | null {
  const def = ACTION_BY_ID[b.action]
  if (!def) return 'Chức năng không tồn tại.'
  if (normalizeKeys(b.keys) !== b.keys) return 'Phím không hợp lệ.'
  if (isReservedKeys(b.keys)) return 'Phím này dành cho hệ thống / cửa sổ, không thể gán.'
  if (def.input && !b.inputRef) return 'Cần chọn một input.'
  if (def.value && b.value !== undefined && (!Number.isFinite(b.value) || b.value < def.value.min || b.value > def.value.max)) {
    return `${def.value.label} phải từ ${def.value.min} đến ${def.value.max}.`
  }
  if (b.global && !isGlobalAllowed(b.keys)) return 'Phím toàn cục cần Ctrl/Alt, hoặc là phím F, PageUp/PageDown, media, Numpad.'
  return null
}

export const UNKNOWN_INPUT = '(input đã xoá)'

export function describeBinding(b: Binding, inputName: (id: string) => string | undefined): string {
  const def = ACTION_BY_ID[b.action]
  if (!def) return b.action
  const name = b.inputRef ? (inputName(b.inputRef) ?? UNKNOWN_INPUT) : ''
  const value = String(b.value ?? def.value?.def ?? '')
  if (def.tpl) return def.tpl.replace('{input}', name).replace('{value}', value)
  return def.input ? `${def.label}: “${name}”` : def.label
}

// ---------------------------------------------------------------- xung đột

export function findConflicts(bindings: readonly Binding[]): Map<string, Binding[]> {
  const by = new Map<string, Binding[]>()
  for (const b of bindings) by.set(b.keys, [...(by.get(b.keys) ?? []), b])
  for (const [k, v] of [...by]) if (v.length < 2) by.delete(k)
  return by
}

/** Các phím tắt hiện đang dùng `keys` (bỏ qua dòng `ignoreId` đang sửa). */
export const conflictingBindings = (bindings: readonly Binding[], keys: string, ignoreId?: string): Binding[] =>
  bindings.filter((b) => b.keys === keys && b.id !== ignoreId)

export interface AssignResult {
  bindings: Binding[]
  /** Các phím tắt cũ bị thay thế. */
  removed: Binding[]
  applied: boolean
}

/**
 * Gán một phím tắt. Nếu phím đã có chủ: 'overwrite' xoá chủ cũ rồi gán; 'cancel' giữ nguyên danh sách.
 * Nếu `nb.id` đã có thì thay tại chỗ. Không bao giờ tạo bản trùng.
 */
export function assignBinding(bindings: readonly Binding[], nb: Binding, onConflict: 'overwrite' | 'cancel'): AssignResult {
  const clash = conflictingBindings(bindings, nb.keys, nb.id)
  if (clash.length > 0 && onConflict === 'cancel') return { bindings: bindings as Binding[], removed: [], applied: false }
  const drop = new Set(clash.map((c) => c.id))
  const kept = bindings.filter((b) => !drop.has(b.id))
  const at = kept.findIndex((b) => b.id === nb.id)
  const next = at >= 0 ? kept.map((b, i) => (i === at ? nb : b)) : [...kept, nb]
  return { bindings: next, removed: clash, applied: true }
}

/** Sửa xung đột có sẵn bằng một cú bấm: giữ dòng `keepId`, bỏ các dòng khác cùng phím. */
export function keepOnly(bindings: readonly Binding[], keepId: string): Binding[] {
  const keep = bindings.find((b) => b.id === keepId)
  if (!keep) return bindings as Binding[]
  return bindings.filter((b) => b.id === keepId || b.keys !== keep.keys)
}

export interface ImportConflict {
  keys: string
  existing: Binding[]
  incoming: Binding
}

export interface MergeResult {
  bindings: Binding[]
  conflicts: ImportConflict[]
  applied: number
  skipped: number
}

/** Gộp phím tắt nhập từ tệp vào danh sách hiện có theo MỘT lựa chọn: 'overwrite' (tệp thắng) hoặc 'skip' (giữ cái cũ). */
export function mergeImported(existing: readonly Binding[], imported: readonly Binding[], mode: 'overwrite' | 'skip'): MergeResult {
  let list = existing.slice()
  const conflicts: ImportConflict[] = []
  let applied = 0
  let skipped = 0
  for (const inc of imported) {
    const nb = list.some((b) => b.id === inc.id) ? { ...inc, id: freshId(inc.id, list) } : inc
    const clash = conflictingBindings(list, nb.keys)
    if (clash.length > 0) conflicts.push({ keys: nb.keys, existing: clash, incoming: inc })
    const r = assignBinding(list, nb, mode === 'overwrite' ? 'overwrite' : 'cancel')
    list = r.bindings
    if (r.applied) applied++
    else skipped++
  }
  return { bindings: list, conflicts, applied, skipped }
}

function freshId(base: string, taken: readonly Binding[]): string {
  const ids = new Set(taken.map((b) => b.id))
  let n = 2
  while (ids.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

// ---------------------------------------------------------------- làm sạch / nhập xuất

const clampInt = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n)))

/** Làm sạch dữ liệu bất kỳ (tệp cài đặt cũ, tệp nhập) thành danh sách hợp lệ. null nếu không phải mảng (=> dùng mặc định). */
export function sanitizeBindings(raw: unknown): Binding[] | null {
  if (!Array.isArray(raw)) return null
  const out: Binding[] = []
  const ids = new Set<string>()
  raw.forEach((r, i) => {
    if (!r || typeof r !== 'object') return
    const o = r as Record<string, unknown>
    const keys = typeof o.keys === 'string' ? normalizeKeys(o.keys) : null
    const def = typeof o.action === 'string' ? ACTION_BY_ID[o.action as ActionId] : undefined
    if (!keys || !def || isReservedKeys(keys)) return
    if (def.input && (typeof o.inputRef !== 'string' || !o.inputRef)) return
    let id = typeof o.id === 'string' && o.id ? o.id : `b-${i}`
    for (let n = 2; ids.has(id); n++) id = `${typeof o.id === 'string' && o.id ? o.id : `b-${i}`}-${n}`
    ids.add(id)
    const b: Binding = { id, keys, action: def.id }
    if (def.input) b.inputRef = o.inputRef as string
    if (def.value) b.value = typeof o.value === 'number' && Number.isFinite(o.value) ? clampInt(o.value, def.value.min, def.value.max) : def.value.def
    if (o.global === true && isGlobalAllowed(keys)) b.global = true
    out.push(b)
  })
  return out
}

export function serializeShortcuts(bindings: readonly Binding[]): string {
  return JSON.stringify({ app: 'mtmix', kind: 'shortcuts', version: 1, bindings }, null, 2)
}

export type ParseResult = { ok: true; bindings: Binding[] } | { ok: false; error: string }

export function parseShortcutsFile(text: string): ParseResult {
  let j: unknown
  try {
    j = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Tệp không phải JSON hợp lệ.' }
  }
  const list = Array.isArray(j) ? j : j && typeof j === 'object' ? (j as Record<string, unknown>).bindings : undefined
  const bindings = sanitizeBindings(list)
  if (!bindings) return { ok: false, error: 'Không tìm thấy danh sách phím tắt trong tệp.' }
  return { ok: true, bindings }
}

// ---------------------------------------------------------------- mặc định (giữ nguyên hành vi cũ)

function makeDefaults(): Binding[] {
  const d: Binding[] = [
    { id: 'def-cut', keys: 'Space', action: 'cut' },
    { id: 'def-fade', keys: 'Enter', action: 'fade' },
    { id: 'def-fade-num', keys: 'NumpadEnter', action: 'fade' }
  ]
  for (let n = 1; n <= 9; n++) {
    d.push({ id: `def-prev-${n}`, keys: String(n), action: 'previewN', value: n })
    d.push({ id: `def-prev-num-${n}`, keys: `Numpad${n}`, action: 'previewN', value: n })
  }
  for (let c = 1; c <= 4; c++) d.push({ id: `def-ov-${c}`, keys: `F${c}`, action: 'overlayToggle', value: c })
  d.push(
    { id: 'def-ppt-next', keys: 'PageDown', action: 'pptNext' },
    { id: 'def-ppt-next-r', keys: 'Right', action: 'pptNext' },
    { id: 'def-ppt-prev', keys: 'PageUp', action: 'pptPrev' },
    { id: 'def-ppt-prev-l', keys: 'Left', action: 'pptPrev' },
    { id: 'def-ppt-black', keys: 'B', action: 'pptBlack' },
    { id: 'def-save', keys: 'Ctrl+S', action: 'save' },
    { id: 'def-save-as', keys: 'Ctrl+Shift+S', action: 'saveAs' },
    { id: 'def-open', keys: 'Ctrl+O', action: 'open' },
    { id: 'def-tab-next', keys: 'Ctrl+Tab', action: 'tabNext' },
    { id: 'def-tab-prev', keys: 'Ctrl+Shift+Tab', action: 'tabPrev' }
  )
  return d
}

export const DEFAULT_BINDINGS: readonly Binding[] = makeDefaults()
export const cloneDefaultBindings = (): Binding[] => DEFAULT_BINDINGS.map((b) => ({ ...b }))

// ---------------------------------------------------------------- kế hoạch đăng ký phím toàn cục

export interface GlobalPlanEntry {
  accelerator: string
  keys: string
  ids: string[]
}
export interface GlobalPlan {
  entries: GlobalPlanEntry[]
  invalid: { id: string; keys: string; reason: string }[]
}

/** Gom các binding `global` theo accelerator (một phím chỉ đăng ký một lần); phím không hợp lệ vào `invalid`. */
export function planGlobalRegistrations(bindings: readonly Binding[]): GlobalPlan {
  const byAccel = new Map<string, GlobalPlanEntry>()
  const invalid: GlobalPlan['invalid'] = []
  for (const b of bindings) {
    if (!b.global) continue
    const accelerator = isGlobalAllowed(b.keys) ? toElectronAccelerator(b.keys) : null
    if (!accelerator) {
      invalid.push({ id: b.id, keys: b.keys, reason: 'Phím này không dùng được làm phím toàn cục.' })
      continue
    }
    const e = byAccel.get(accelerator)
    if (e) e.ids.push(b.id)
    else byAccel.set(accelerator, { accelerator, keys: b.keys, ids: [b.id] })
  }
  return { entries: [...byAccel.values()], invalid }
}
