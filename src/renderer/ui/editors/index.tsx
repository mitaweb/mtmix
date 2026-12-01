import type { ExtraInputConfig } from '@shared/inputKinds2'
import { AnimatedImageEditor } from './AnimatedImageEditor'
import { AudioDeviceEditor } from './AudioDeviceEditor'
import { AudioFileEditor } from './AudioFileEditor'
import { ColorBarsEditor } from './ColorBarsEditor'
import { ListEditor } from './ListEditor'
import { PhotosEditor } from './PhotosEditor'
import { TitleTemplateEditor } from './TitleTemplateEditor'
import { VirtualEditor } from './VirtualEditor'
import type { PickFiles } from './fields'

export type { EditorProps, PickFiles } from './fields'

/**
 * Chọn editor theo kind. `patch` nhận Partial của đúng config (dispatch updateInput).
 * Dùng trong InputEditor: {isExtraConfig(input) && <ExtraInputEditor input={input} patch={patch} .../>}
 */
export function ExtraInputEditor({
  input,
  patch,
  pickFiles,
  pickFolder,
  inputs
}: {
  input: ExtraInputConfig
  patch: (p: Record<string, unknown>) => void
  pickFiles: PickFiles
  pickFolder?: () => Promise<string[]>
  inputs: { id: string; name: string }[]
}) {
  // Mỗi editor tự kiểu hoá patch theo config của nó; ở đây chỉ cần chuyển tiếp.
  const p = patch as never
  switch (input.kind) {
    case 'list':
      return <ListEditor input={input} patch={p} pickFiles={pickFiles} />
    case 'audioFile':
      return <AudioFileEditor input={input} patch={p} pickFiles={pickFiles} />
    case 'audioDevice':
      return <AudioDeviceEditor input={input} patch={p} />
    case 'photos':
      return <PhotosEditor input={input} patch={p} pickFiles={pickFiles} pickFolder={pickFolder} />
    case 'colorBars':
      return <ColorBarsEditor input={input} patch={p} />
    case 'animatedImage':
      return <AnimatedImageEditor input={input} patch={p} pickFiles={pickFiles} />
    case 'virtual':
      return <VirtualEditor input={input} patch={p} inputs={inputs} />
    case 'titleTemplate':
      return <TitleTemplateEditor input={input} patch={p} />
  }
}
