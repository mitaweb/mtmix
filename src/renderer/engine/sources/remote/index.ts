import { isRemoteInputConfig, pptMode, type RemoteInputConfig } from '@shared/remoteInputs'
import type { InputSource } from '../types'
import { BrowserSource } from './browserSource'
import { PowerPointLiveSource } from './powerpointLiveSource'
import { PowerPointSource } from './powerpointSource'
import { StreamSource } from './streamSource'

export { isRemoteInputConfig }

/** Tạo source cho input từ xa. Gọi từ createSource(): `if (isRemoteInputConfig(config)) return createRemoteSource(config)`. */
export function createRemoteSource(config: RemoteInputConfig): InputSource {
  switch (config.kind) {
    case 'stream':
      return new StreamSource(config.id, config)
    case 'browser':
      return new BrowserSource(config.id, config)
    case 'powerpoint':
      return pptMode(config) === 'live' ? new PowerPointLiveSource(config.id, config) : new PowerPointSource(config.id, config)
  }
}
