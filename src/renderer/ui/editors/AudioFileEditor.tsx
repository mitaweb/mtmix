import { Pause, Play, RotateCcw } from 'lucide-react'
import type { AudioFileInput } from '@shared/inputKinds2'
import { Check, Field, type EditorProps, type PickFiles } from './fields'

/** Tệp âm thanh (mp3, wav, aac, ogg): chọn tệp, phát/tạm dừng, lặp. */
export function AudioFileEditor({ input, patch, pickFiles }: EditorProps<AudioFileInput> & { pickFiles: PickFiles }) {
  return (
    <div className="flex flex-col gap-3">
      <Field label="Tệp âm thanh">
        <div className="flex gap-2">
          <input className="field" readOnly value={input.path} title={input.path} placeholder="Chưa chọn tệp" />
          <button
            type="button"
            className="btn shrink-0"
            onClick={async () => {
              const [path] = await pickFiles('audio')
              if (path) patch({ path })
            }}
          >
            Đổi tệp…
          </button>
        </div>
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" onClick={() => patch({ playing: !input.playing })}>
          {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <button className="btn" onClick={() => patch({ restartToken: input.restartToken + 1, playing: true })}>
          <RotateCcw size={14} /> Phát lại
        </button>
        <Check label="Lặp lại" checked={input.loop} onChange={(loop) => patch({ loop })} />
      </div>
    </div>
  )
}
