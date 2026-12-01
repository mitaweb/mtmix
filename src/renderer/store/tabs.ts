// Tab nhóm input (thuần). "Tất cả" không phải một tab: activeTabId === null.

import type { InputConfig } from '@shared/types'

export interface InputTab {
  id: string
  name: string
  inputIds: string[]
}

/** Phần trạng thái mà tab đọc/ghi (ProductionState thoả cấu trúc này). */
export interface TabsSlice {
  inputs: InputConfig[]
  tabs: InputTab[]
  activeTabId: string | null
}

export type TabAction =
  | { type: 'createTab'; id: string; name?: string }
  | { type: 'renameTab'; id: string; name: string }
  | { type: 'deleteTab'; id: string }
  | { type: 'moveTab'; id: string; toIndex: number }
  | { type: 'assignInputToTab'; tabId: string; inputId: string }
  | { type: 'unassignInputFromTab'; tabId: string; inputId: string }
  | { type: 'setActiveTab'; id: string | null }
  | { type: 'cycleTab'; dir: 1 | -1 }

export const TAB_ACTION_TYPES: ReadonlySet<string> = new Set<TabAction['type']>([
  'createTab',
  'renameTab',
  'deleteTab',
  'moveTab',
  'assignInputToTab',
  'unassignInputFromTab',
  'setActiveTab',
  'cycleTab'
])

export const isTabAction = (a: { type: string }): a is TabAction => TAB_ACTION_TYPES.has(a.type)

export const defaultTabName = (tabs: readonly InputTab[]): string => `Tab ${tabs.length + 1}`

/** Gỡ input đã xoá khỏi mọi tab (giữ nguyên tham chiếu nếu không đổi). */
export function pruneTabs(tabs: InputTab[], liveIds: ReadonlySet<string>): InputTab[] {
  let changed = false
  const next = tabs.map((t) => {
    const inputIds = t.inputIds.filter((id) => liveIds.has(id))
    if (inputIds.length === t.inputIds.length) return t
    changed = true
    return { ...t, inputIds }
  })
  return changed ? next : tabs
}

/** Làm sạch danh sách tab thô (đọc từ file): id duy nhất, tên không rỗng, input phải tồn tại. */
export function sanitizeTabs(raw: unknown, liveIds: ReadonlySet<string>): InputTab[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: InputTab[] = []
  for (const r of raw) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) continue
    const o = r as Record<string, unknown>
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id)) continue
    seen.add(o.id)
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim() : defaultTabName(out)
    const inputIds = Array.isArray(o.inputIds)
      ? [...new Set(o.inputIds.filter((x): x is string => typeof x === 'string' && liveIds.has(x)))]
      : []
    out.push({ id: o.id, name, inputIds })
  }
  return out
}

export function reduceTabs<S extends TabsSlice>(s: S, a: TabAction): S {
  const hasTab = (id: string): boolean => s.tabs.some((t) => t.id === id)
  switch (a.type) {
    case 'createTab': {
      if (!a.id || hasTab(a.id)) return s
      const name = a.name?.trim() || defaultTabName(s.tabs)
      return { ...s, tabs: [...s.tabs, { id: a.id, name, inputIds: [] }] }
    }
    case 'renameTab': {
      const name = a.name.trim()
      const tab = s.tabs.find((t) => t.id === a.id)
      if (!tab || !name || tab.name === name) return s
      return { ...s, tabs: s.tabs.map((t) => (t.id === a.id ? { ...t, name } : t)) }
    }
    case 'deleteTab': {
      if (!hasTab(a.id)) return s
      return {
        ...s,
        tabs: s.tabs.filter((t) => t.id !== a.id),
        activeTabId: s.activeTabId === a.id ? null : s.activeTabId
      }
    }
    case 'moveTab': {
      const from = s.tabs.findIndex((t) => t.id === a.id)
      if (from < 0) return s
      const to = Math.max(0, Math.min(s.tabs.length - 1, a.toIndex))
      if (to === from) return s
      const tabs = s.tabs.slice()
      const [moved] = tabs.splice(from, 1)
      tabs.splice(to, 0, moved)
      return { ...s, tabs }
    }
    case 'assignInputToTab': {
      const tab = s.tabs.find((t) => t.id === a.tabId)
      if (!tab || !s.inputs.some((i) => i.id === a.inputId) || tab.inputIds.includes(a.inputId)) return s
      return { ...s, tabs: s.tabs.map((t) => (t === tab ? { ...t, inputIds: [...t.inputIds, a.inputId] } : t)) }
    }
    case 'unassignInputFromTab': {
      const tab = s.tabs.find((t) => t.id === a.tabId)
      if (!tab || !tab.inputIds.includes(a.inputId)) return s
      return { ...s, tabs: s.tabs.map((t) => (t === tab ? { ...t, inputIds: t.inputIds.filter((x) => x !== a.inputId) } : t)) }
    }
    case 'setActiveTab': {
      if (a.id !== null && !hasTab(a.id)) return s
      return s.activeTabId === a.id ? s : { ...s, activeTabId: a.id }
    }
    case 'cycleTab': {
      if (s.tabs.length === 0) return s
      // Vòng: Tất cả (-1) -> tab 0 -> ... -> tab n-1 -> Tất cả.
      const order = [null, ...s.tabs.map((t) => t.id)]
      const cur = Math.max(0, order.indexOf(s.activeTabId))
      const next = order[(cur + a.dir + order.length) % order.length]
      return { ...s, activeTabId: next }
    }
  }
}

export interface VisibleInput {
  input: InputConfig
  /** Số thứ tự toàn cục (phím 1–9 luôn theo số này). */
  number: number
}

/** Input hiển thị ở tab đang chọn, giữ thứ tự toàn cục. */
export function visibleInputs(s: TabsSlice): VisibleInput[] {
  const tab = s.activeTabId ? s.tabs.find((t) => t.id === s.activeTabId) : undefined
  const members = tab ? new Set(tab.inputIds) : null
  const out: VisibleInput[] = []
  s.inputs.forEach((input, i) => {
    if (!members || members.has(input.id)) out.push({ input, number: i + 1 })
  })
  return out
}

export interface TabBadge {
  count: number
  program: boolean
  preview: boolean
}

export function tabBadges(s: TabsSlice & { programId: string | null; previewId: string | null }): {
  all: TabBadge
  byTab: Record<string, TabBadge>
} {
  const badge = (ids: readonly string[]): TabBadge => ({
    count: ids.length,
    program: s.programId !== null && ids.includes(s.programId),
    preview: s.previewId !== null && ids.includes(s.previewId)
  })
  const byTab: Record<string, TabBadge> = {}
  for (const t of s.tabs) byTab[t.id] = badge(t.inputIds)
  return { all: badge(s.inputs.map((i) => i.id)), byTab }
}
