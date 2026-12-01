import type { RemoteInputConfig } from '@shared/remoteInputs'
import { BrowserFields } from './BrowserFields'
import { PowerPointFields } from './PowerPointFields'
import { StreamFields } from './StreamFields'

export { REMOTE_ADD_ORDER, REMOTE_KIND_META } from './remoteKinds'

/**
 * Các trường chỉnh sửa riêng của input từ xa; đặt trong thân InputEditor:
 * `{isRemoteInputConfig(input) && <RemoteInputFields input={input} patch={patch} />}`
 */
export function RemoteInputFields({ input, patch }: { input: RemoteInputConfig; patch: (p: Partial<RemoteInputConfig>) => void }) {
  switch (input.kind) {
    case 'stream':
      return <StreamFields input={input} patch={patch} />
    case 'browser':
      return <BrowserFields input={input} patch={patch} />
    case 'powerpoint':
      return <PowerPointFields input={input} patch={patch} />
  }
}
