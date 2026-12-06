import { contextBridge, ipcRenderer, sharedTexture } from 'electron'
import { IPC } from '@shared/ipc'
import { toFileUrl } from '@shared/fileUrl'
import { OUTPUT_IPC } from '@shared/output'
import { createRemoteInputsApi } from '@shared/remoteInputs'
import type { OutputState } from '@shared/output'
import type { UpdateState } from '@shared/update'
import type { PerfLoad } from '@shared/perf'
import type { DisplayInfo, GlobalShortcutStatus, MtmixApi, OutputApi, PerfStallEvent } from '@shared/types'

function outputApi(ch: { start: string; stop: string; chunk: string; status: string }): OutputApi {
  return {
    start: () => ipcRenderer.invoke(ch.start),
    stop: () => ipcRenderer.invoke(ch.stop),
    chunk: (bytes) => ipcRenderer.send(ch.chunk, bytes),
    onStatus: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, s: OutputState): void => cb(s)
      ipcRenderer.on(ch.status, listener)
      return () => ipcRenderer.removeListener(ch.status, listener)
    }
  }
}

const api: MtmixApi = {
  platform: process.platform,
  openMediaFiles: (kind) => ipcRenderer.invoke(IPC.openMedia, kind),
  listScreenSources: () => ipcRenderer.invoke(IPC.screenSources),
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch),
  saveProject: (json, path, saveAs = false) => ipcRenderer.invoke(IPC.projectSave, json, path, saveAs),
  openProject: () => ipcRenderer.invoke(IPC.projectOpen),
  chooseDirectory: () => ipcRenderer.invoke(IPC.chooseDirectory),
  pickImageFolder: () => ipcRenderer.invoke(IPC.pickImageFolder),
  record: outputApi({
    start: OUTPUT_IPC.recordStart,
    stop: OUTPUT_IPC.recordStop,
    chunk: OUTPUT_IPC.recordChunk,
    status: OUTPUT_IPC.recordStatus
  }),
  stream: outputApi({
    start: OUTPUT_IPC.streamStart,
    stop: OUTPUT_IPC.streamStop,
    chunk: OUTPUT_IPC.streamChunk,
    status: OUTPUT_IPC.streamStatus
  }),
  setDirty: (dirty) => ipcRenderer.send(IPC.appSetDirty, dirty),
  setLive: (active) => ipcRenderer.send(IPC.appSetLive, active),
  onSaveThenClose: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.appSaveThenClose, listener)
    return () => ipcRenderer.removeListener(IPC.appSaveThenClose, listener)
  },
  onWindowVisible: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, visible: boolean): void => cb(visible)
    ipcRenderer.on(IPC.appWindowVisible, listener)
    return () => ipcRenderer.removeListener(IPC.appWindowVisible, listener)
  },
  closeNow: () => ipcRenderer.send(IPC.appCloseNow),
  listDisplays: () => ipcRenderer.invoke('output:list-displays'),
  onDisplaysChanged: (cb) => {
    const l = (_e: Electron.IpcRendererEvent, d: DisplayInfo[]): void => cb(d)
    ipcRenderer.on(IPC.displaysChanged, l)
    return () => ipcRenderer.removeListener(IPC.displaysChanged, l)
  },
  fileUrl: toFileUrl,
  remote: createRemoteInputsApi(ipcRenderer, undefined, (dispatch) =>
    sharedTexture?.setSharedTextureReceiver(async (data, meta) => dispatch(data.importedSharedTexture, meta))
  ),
  updater: {
    getInfo: () => ipcRenderer.invoke(IPC.updaterInfo),
    check: () => ipcRenderer.invoke(IPC.updaterCheck),
    download: () => ipcRenderer.invoke(IPC.updaterDownload),
    cancel: () => ipcRenderer.send(IPC.updaterCancel),
    install: () => ipcRenderer.invoke(IPC.updaterInstall),
    onState: (cb) => {
      const l = (_e: Electron.IpcRendererEvent, s: UpdateState): void => cb(s)
      ipcRenderer.on(IPC.updaterState, l)
      return () => ipcRenderer.removeListener(IPC.updaterState, l)
    }
  },
  perf: {
    sendSample: (sample) => ipcRenderer.send(IPC.perfSample, sample),
    onStall: (cb) => {
      const l = (_e: Electron.IpcRendererEvent, s: PerfStallEvent): void => cb(s)
      ipcRenderer.on(IPC.perfStall, l)
      return () => ipcRenderer.removeListener(IPC.perfStall, l)
    },
    openLogDir: () => ipcRenderer.invoke(IPC.perfOpenDir),
    onStats: (cb) => {
      const l = (_e: Electron.IpcRendererEvent, s: PerfLoad): void => cb(s)
      ipcRenderer.on(IPC.perfStats, l)
      return () => ipcRenderer.removeListener(IPC.perfStats, l)
    }
  },
  shortcuts: {
    exportFile: (json) => ipcRenderer.invoke(IPC.shortcutsExport, json),
    importFile: () => ipcRenderer.invoke(IPC.shortcutsImport),
    setSuspended: (s) => ipcRenderer.send(IPC.shortcutsSuspend, s),
    probe: (keys) => ipcRenderer.invoke(IPC.shortcutsProbe, keys),
    getGlobalStatus: () => ipcRenderer.invoke(IPC.shortcutsStatus),
    onGlobalStatus: (cb) => {
      const l = (_e: Electron.IpcRendererEvent, s: GlobalShortcutStatus): void => cb(s)
      ipcRenderer.on(IPC.shortcutsStatusPush, l)
      return () => ipcRenderer.removeListener(IPC.shortcutsStatusPush, l)
    },
    onGlobalTrigger: (cb) => {
      const l = (_e: Electron.IpcRendererEvent, id: string): void => cb(id)
      ipcRenderer.on(IPC.shortcutsTrigger, l)
      return () => ipcRenderer.removeListener(IPC.shortcutsTrigger, l)
    }
  }
}

contextBridge.exposeInMainWorld('mtmix', api)
