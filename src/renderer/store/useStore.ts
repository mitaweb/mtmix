import { create } from 'zustand'
import { defaultTitleTemplate, type TitleTemplateKind } from '@shared/inputKinds2'
import { DEFAULT_SETTINGS, type AppSettings, type InputConfig, type InputKind } from '@shared/types'
import type { OutputState } from '@shared/output'
import { api } from '../bridge'
import { DEFAULT_AUDIO_STATE, audioReducer, type AudioAction, type AudioState } from './audio'
import { IDLE_OUTPUT, type OutputKind } from './outputs'
import {
  DEFAULT_NAMES,
  createInitialState,
  makeInput,
  productionReducer,
  type ProductionAction,
  type ProductionState
} from './production'
import { parseProject, serializeProject } from './project'

/** Các action làm thay đổi nội dung dự án (đánh dấu chưa lưu). */
const CONFIG_ACTIONS = new Set<ProductionAction['type']>([
  'addInput',
  'removeInput',
  'renameInput',
  'reorderInput',
  'updateInput',
  'assignOverlay',
  'toggleOverlayInput',
  'setDuration',
  'createTab',
  'renameTab',
  'deleteTab',
  'moveTab',
  'assignInputToTab',
  'unassignInputFromTab'
])

interface AppState {
  production: ProductionState
  audio: AudioState
  outputs: Record<OutputKind, OutputState>
  fps: number
  projectPath: string | null
  dirty: boolean
  editingId: string | null
  settingsOpen: boolean
  settings: AppSettings
  toast: string | null

  dispatch: (a: ProductionAction) => void
  dispatchAudio: (a: AudioAction) => void
  setOutputState: (kind: OutputKind, s: OutputState) => void
  setFps: (fps: number) => void
  setEditing: (id: string | null) => void
  setSettingsOpen: (open: boolean) => void
  showToast: (msg: string) => void

  addInputOfKind: (kind: InputKind, template?: TitleTemplateKind) => Promise<void>
  saveProject: (saveAs?: boolean) => Promise<void>
  openProject: () => Promise<void>
  loadSettings: () => Promise<void>
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
}

const TEMPLATE_NAMES: Record<TitleTemplateKind, string> = {
  ticker: 'Chữ chạy',
  clock: 'Đồng hồ',
  countdown: 'Đếm ngược',
  scoreboard: 'Bảng tỉ số'
}

/** Loại input cần chọn nguồn / tệp ngay sau khi thêm: mở hộp thuộc tính. */
const NEEDS_SETUP: ReadonlySet<InputKind> = new Set<InputKind>([
  'camera',
  'screen',
  'list',
  'audioFile',
  'audioDevice',
  'photos',
  'animatedImage',
  'virtual',
  'stream',
  'browser',
  'powerpoint'
])

let toastTimer: ReturnType<typeof setTimeout> | undefined

const basename = (p: string): string => p.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || p

export const useStore = create<AppState>((set, get) => ({
  production: createInitialState(),
  audio: DEFAULT_AUDIO_STATE,
  outputs: { record: IDLE_OUTPUT, stream: IDLE_OUTPUT },
  fps: 0,
  projectPath: null,
  dirty: false,
  editingId: null,
  settingsOpen: false,
  settings: DEFAULT_SETTINGS,
  toast: null,

  dispatch: (a) =>
    set((s) => {
      const next = productionReducer(s.production, a)
      if (next === s.production) return s
      return { production: next, dirty: s.dirty || CONFIG_ACTIONS.has(a.type) }
    }),
  dispatchAudio: (a) =>
    set((s) => {
      const next = audioReducer(s.audio, a)
      if (next === s.audio) return s
      return { audio: next, dirty: s.dirty || a.type !== 'setMonitor' }
    }),
  setOutputState: (kind, state) => set((s) => ({ outputs: { ...s.outputs, [kind]: state } })),
  setFps: (fps) => set({ fps }),
  setEditing: (editingId) => set({ editingId }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  showToast: (msg) => {
    set({ toast: msg })
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => set({ toast: null }), 4500)
  },

  addInputOfKind: async (kind, template) => {
    const { dispatch, production } = get()
    const sameKind = production.inputs.filter(
      (i) => i.kind === kind && (kind !== 'titleTemplate' || (i as { template?: string }).template === template)
    ).length
    /** Thêm input; đang ở một tab riêng thì tự gán input vào tab đó. */
    const add = (input: InputConfig): void => {
      dispatch({ type: 'addInput', input })
      const tabId = get().production.activeTabId
      if (tabId) dispatch({ type: 'assignInputToTab', tabId, inputId: input.id })
    }
    const numbered = (base: string): string => (sameKind > 0 ? `${base} ${sameKind + 1}` : base)

    if (kind === 'image' || kind === 'video') {
      const paths = await api.openMediaFiles(kind)
      for (const path of paths) {
        add(makeInput(kind, crypto.randomUUID(), { path, name: basename(path) }))
      }
      return
    }
    const id = crypto.randomUUID()
    if (kind === 'titleTemplate') {
      const t = template ?? 'ticker'
      const name = numbered(TEMPLATE_NAMES[t])
      add(defaultTitleTemplate(t, id, name) as InputConfig)
      get().setEditing(id)
      return
    }
    add(makeInput(kind, id, { name: numbered(DEFAULT_NAMES[kind]) }))
    if (NEEDS_SETUP.has(kind)) get().setEditing(id)
  },

  saveProject: async (saveAs = false) => {
    const { production, settings, projectPath } = get()
    const json = serializeProject(production, {
      stream: { url: settings.stream.url, bitrateKbps: settings.stream.bitrateKbps },
      audio: get().audio.master
    })
    try {
      const path = await api.saveProject(json, projectPath, saveAs)
      if (path) {
        set({ projectPath: path, dirty: false })
        get().showToast('Đã lưu dự án.')
      }
    } catch {
      get().showToast('Không lưu được dự án.')
    }
  },

  openProject: async () => {
    if (get().dirty && !window.confirm('Dự án hiện tại chưa lưu. Vẫn mở dự án khác?')) return
    try {
      const file = await api.openProject()
      if (!file) return
      const parsed = parseProject(file.json)
      if (!parsed.ok) {
        get().showToast(parsed.error)
        return
      }
      const p = parsed.project
      get().dispatch({
        type: 'loadProject',
        inputs: p.inputs,
        overlays: p.overlays,
        durationMs: p.durationMs,
        tbarKind: p.tbarKind,
        tabs: p.tabs
      })
      get().dispatchAudio({ type: 'loadAudio', audio: p.masterAudio })
      set({ projectPath: file.path, dirty: false })
      if (p.stream) {
        await get().updateSettings({ stream: { ...get().settings.stream, ...p.stream } })
      }
      get().showToast('Đã mở dự án.')
    } catch {
      get().showToast('Không mở được dự án.')
    }
  },

  loadSettings: async () => set({ settings: await api.getSettings() }),
  updateSettings: async (patch) => set({ settings: await api.updateSettings(patch) })
}))

export const nowMs = (): number => performance.now()
