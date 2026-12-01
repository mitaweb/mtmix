import type { ExtraInputConfig } from '@shared/inputKinds2'
import { AnimatedImageSource } from './animatedImage'
import { AudioDeviceSource } from './audioDevice'
import { AudioFileSource } from './audioFile'
import { ColorBarsSource } from './colorBars'
import type { ExtraSourceDeps } from './deps'
import { ListSource } from './list'
import { PhotosSource } from './photos'
import { TitleTemplateSource } from './titleTemplate'
import type { InputSource } from './types'
import { VirtualSource } from './virtual'

export type { ExtraSourceDeps } from './deps'

const EXTRA_KINDS: ReadonlySet<string> = new Set(['list', 'audioFile', 'audioDevice', 'photos', 'colorBars', 'animatedImage', 'virtual', 'titleTemplate'])

/** Type guard: config thuộc các loại input bổ sung? */
export function isExtraConfig(config: { kind: string }): config is ExtraInputConfig {
  return EXTRA_KINDS.has(config.kind)
}

export function createExtraSource(config: ExtraInputConfig, deps: ExtraSourceDeps = {}): InputSource {
  switch (config.kind) {
    case 'list':
      return new ListSource(config.id, config, deps)
    case 'audioFile':
      return new AudioFileSource(config.id, config, deps)
    case 'audioDevice':
      return new AudioDeviceSource(config.id, config, deps)
    case 'photos':
      return new PhotosSource(config.id, config, deps)
    case 'colorBars':
      return new ColorBarsSource(config.id, config)
    case 'animatedImage':
      return new AnimatedImageSource(config.id, config, deps)
    case 'virtual':
      return new VirtualSource(config.id, config, deps)
    case 'titleTemplate':
      return new TitleTemplateSource(config.id, config, deps)
  }
}
