export const IPC = {
  appSetDirty: 'app:set-dirty',
  appSetLive: 'app:set-live',
  appWindowVisible: 'app:window-visible',
  appSaveThenClose: 'app:save-then-close',
  appCloseNow: 'app:close-now',
  displaysChanged: 'output:displays-changed',
  openMedia: 'media:open',
  screenSources: 'screen:sources',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  projectSave: 'project:save',
  projectOpen: 'project:open',
  chooseDirectory: 'dialog:directory',
  pickImageFolder: 'dialog:image-folder',
  shortcutsExport: 'shortcuts:export',
  shortcutsImport: 'shortcuts:import',
  shortcutsSuspend: 'shortcuts:suspend',
  shortcutsProbe: 'shortcuts:probe',
  shortcutsStatus: 'shortcuts:status',
  shortcutsStatusPush: 'shortcuts:status-push',
  shortcutsTrigger: 'shortcuts:trigger',
  updaterInfo: 'updater:info',
  updaterCheck: 'updater:check',
  updaterDownload: 'updater:download',
  updaterCancel: 'updater:cancel',
  updaterInstall: 'updater:install',
  updaterState: 'updater:state'
} as const

/** Scheme tuỳ chỉnh để renderer đọc file cục bộ (video có Range). */
export const FILE_SCHEME = 'mtmix-file'
