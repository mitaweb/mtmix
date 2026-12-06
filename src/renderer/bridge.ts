import { toFileUrl } from '@shared/fileUrl'
import type { RemoteInputsApi } from '@shared/remoteInputs'
import { DEFAULT_SETTINGS, type AppSettings, type MtmixApi, type OutputApi, type ShortcutsApi, type UpdaterApi } from '@shared/types'
import { updateErrorMessage } from '@shared/update'

let memSettings: AppSettings = DEFAULT_SETTINGS

const noOutput: OutputApi = {
  start: async () => ({ ok: false, error: 'Ghi hình / stream chỉ khả dụng trong ứng dụng MTMix.' }),
  stop: async () => ({ status: 'idle', logTail: [] }),
  chunk: () => undefined,
  onStatus: () => () => undefined
}

const NO_REMOTE = 'Input này chỉ chạy trong ứng dụng MTMix.'
const noRemote: RemoteInputsApi = {
  stream: {
    start: async () => ({ ok: false, error: NO_REMOTE }),
    stop: async () => undefined,
    onData: () => () => undefined,
    onStatus: () => () => undefined
  },
  browser: {
    start: async () => ({ ok: false, error: NO_REMOTE }),
    update: async () => undefined,
    stop: async () => undefined,
    reload: async () => undefined,
    interact: async () => undefined,
    pickHtml: async () => null
  },
  powerpoint: {
    pick: async () => null,
    export: async () => ({ ok: false, slides: [], error: NO_REMOTE }),
    live: {
      start: async () => ({ ok: false, error: NO_REMOTE }),
      command: async () => undefined,
      stop: async () => undefined,
      onFrame: () => () => undefined,
      onState: () => () => undefined
    }
  }
}

const noShortcuts: ShortcutsApi = {
  exportFile: async () => null,
  importFile: async () => null,
  setSuspended: () => undefined,
  probe: async () => ({ ok: true }),
  getGlobalStatus: async () => ({ registered: [], failed: [] }),
  onGlobalStatus: () => () => undefined,
  onGlobalTrigger: () => () => undefined
}

const noUpdater: UpdaterApi = {
  getInfo: async () => ({ currentVersion: '0.0.0', installKind: 'dev', state: { phase: 'idle' } }),
  check: async () => ({ phase: 'error', code: 'dev-build', message: updateErrorMessage('dev-build', {}) }),
  download: async () => ({ phase: 'error', code: 'dev-build', message: updateErrorMessage('dev-build', {}) }),
  cancel: () => undefined,
  install: async () => ({ ok: false, error: updateErrorMessage('dev-build', {}) }),
  onState: () => () => undefined
}

/** Bản thay thế khi mở renderer trong trình duyệt thường (chỉ để xem giao diện). */
const browserFallback: MtmixApi = {
  platform: 'browser',
  openMediaFiles: async () => [],
  listScreenSources: async () => [],
  getSettings: async () => memSettings,
  updateSettings: async (patch) => {
    memSettings = { ...memSettings, ...patch, stream: { ...memSettings.stream, ...(patch.stream ?? {}) } }
    return memSettings
  },
  saveProject: async () => null,
  openProject: async () => null,
  chooseDirectory: async () => null,
  pickImageFolder: async () => [],
  record: noOutput,
  stream: noOutput,
  listDisplays: async () => [],
  onDisplaysChanged: () => () => undefined,
  setDirty: () => undefined,
  setLive: () => undefined,
  onSaveThenClose: () => () => undefined,
  onWindowVisible: () => () => undefined,
  closeNow: () => window.close(),
  fileUrl: toFileUrl,
  remote: noRemote,
  shortcuts: noShortcuts,
  updater: noUpdater,
  perf: { sendSample: () => undefined, onStall: () => () => undefined, openLogDir: async () => '', onStats: () => () => undefined }
}

export const api: MtmixApi = window.mtmix ?? browserFallback
export const inElectron = window.mtmix !== undefined
