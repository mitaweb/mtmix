import type { InputConfig } from '@shared/types'
import { ColorSource } from './color'
import { createExtraSource, isExtraConfig, type ExtraSourceDeps } from './extra'
import { ImageSource } from './image'
import { createRemoteSource, isRemoteInputConfig } from './remote'
import { CameraSource, ScreenSource } from './mediaStream'
import { TitleSource } from './title'
import type { InputSource } from './types'
import { VideoSource } from './video'

export type { InputSource, Rect } from './types'
export type { ExtraSourceDeps } from './extra'

export function createSource(config: InputConfig, deps?: ExtraSourceDeps): InputSource {
  if (isExtraConfig(config)) return createExtraSource(config, deps)
  if (isRemoteInputConfig(config)) return createRemoteSource(config)
  switch (config.kind) {
    case 'color':
      return new ColorSource(config.id, config)
    case 'image':
      return new ImageSource(config.id, config)
    case 'video':
      return new VideoSource(config.id, config, deps)
    case 'title':
      return new TitleSource(config.id, config)
    case 'camera':
      return new CameraSource(config.id, config)
    case 'screen':
      return new ScreenSource(config.id, config)
  }
}
