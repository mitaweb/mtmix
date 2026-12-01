export const IPC = {
  appSetDirty: 'app:set-dirty',
  appSaveThenClose: 'app:save-then-close',
  appCloseNow: 'app:close-now',
  openMedia: 'media:open',
  screenSources: 'screen:sources',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  projectSave: 'project:save',
  projectOpen: 'project:open',
  chooseDirectory: 'dialog:directory',
  pickImageFolder: 'dialog:image-folder'
} as const

/** Scheme tuỳ chỉnh để renderer đọc file cục bộ (video có Range). */
export const FILE_SCHEME = 'mtmix-file'
