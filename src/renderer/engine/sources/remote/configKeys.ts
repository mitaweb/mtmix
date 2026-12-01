import { pptMode, type BrowserInput, type PowerPointInput, type StreamInput } from '@shared/remoteInputs'

// Khoá cấu hình: nếu khoá đổi thì source phải được tạo lại (update() trả false), ngược lại áp tại chỗ.

export const streamConnectionKey = (c: StreamInput): string =>
  JSON.stringify([c.protocol, c.mode, c.url, c.listenPort, c.listenApp, c.streamKey, c.latencyMs, c.passphrase, c.rtspTcp, c.reconnect])

export const browserSurfaceKey = (c: BrowserInput): string => JSON.stringify([c.url, c.width, c.height, c.transparent])

export const pptFileKey = (c: PowerPointInput): string => JSON.stringify([c.path, pptMode(c)])
