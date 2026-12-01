import { Music, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import type { ListInput } from '@shared/inputKinds2'
import { FileListEditor } from './FileListEditor'
import { Check, type EditorProps, type PickFiles } from './fields'
import { MediaTimeline } from './MediaTimeline'
import { PlaybackOptions } from './PlaybackOptions'

/** Danh sách phát: thêm/sắp xếp tệp, Trước/Sau/nhảy tới mục, tự chuyển, lặp, xáo. */
export function ListEditor({ input, patch, pickFiles }: EditorProps<ListInput> & { pickFiles: PickFiles }) {
  const issue = (cmd: ListInput['cmd'], cmdIndex = input.cmdIndex): void => patch({ cmd, cmdIndex, cmdToken: input.cmdToken + 1 })
  const empty = input.paths.length === 0
  return (
    <div className="flex flex-col gap-3">
      <FileListEditor
        paths={input.paths}
        current={input.index}
        onChange={(paths) => patch({ paths, index: Math.min(input.index, Math.max(0, paths.length - 1)) })}
        addLabel="Thêm video…"
        onAdd={async () => {
          const added = await pickFiles('video')
          if (added.length) patch({ paths: [...input.paths, ...added] })
        }}
        extraAction={{
          label: 'Thêm âm thanh…',
          title: 'Thêm tệp âm thanh (mp3, wav, aac, ogg)',
          icon: <Music size={13} />,
          onClick: async () => {
            const added = await pickFiles('audio')
            if (added.length) patch({ paths: [...input.paths, ...added] })
          }
        }}
        onJump={(i) => issue('jump', i)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" disabled={empty} onClick={() => issue('prev')} title="Mục trước" aria-label="Mục trước">
          <SkipBack size={14} /> Trước
        </button>
        <button className="btn" disabled={empty} onClick={() => patch({ playing: !input.playing })} title={input.playing ? 'Tạm dừng' : 'Phát'}>
          {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <button className="btn" disabled={empty} onClick={() => patch({ restartToken: input.restartToken + 1, playing: true })} title="Phát lại mục hiện tại">
          <RotateCcw size={14} /> Phát lại
        </button>
        <button className="btn" disabled={empty} onClick={() => issue('next')} title="Mục kế" aria-label="Mục kế">
          Sau <SkipForward size={14} />
        </button>
        <span className="ml-auto text-[12px] tabular-nums text-mute">{empty ? '—' : `Mục ${Math.min(input.index, input.paths.length - 1) + 1}/${input.paths.length}`}</span>
      </div>
      {!empty && <MediaTimeline input={input} patch={patch as (p: Record<string, unknown>) => void} showPlay={false} />}
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <Check label="Tự chuyển mục khi hết" checked={input.autoAdvance} onChange={(autoAdvance) => patch({ autoAdvance })} />
        <Check label="Lặp lại danh sách" checked={input.loop} onChange={(loop) => patch({ loop })} />
        <Check label="Xáo trộn" checked={input.shuffle} onChange={(shuffle) => patch({ shuffle })} />
      </div>
      <PlaybackOptions input={input} patch={patch} />
      <p className="text-[11px] text-mute">Đổi danh sách sẽ tải lại input. Tệp chỉ có tiếng hiện thẻ âm thanh thay cho hình.</p>
    </div>
  )
}
