import { FolderOpen, Pause, Play, RotateCcw } from 'lucide-react'
import type { PhotosInput } from '@shared/inputKinds2'
import { FileListEditor } from './FileListEditor'
import { Check, NumField, type EditorProps, type PickFiles } from './fields'

/**
 * Ảnh trình chiếu. `pickFolder` (tuỳ chọn) trả về danh sách ảnh trong thư mục người dùng chọn;
 * không truyền thì chỉ có nút chọn nhiều tệp.
 */
export function PhotosEditor({
  input,
  patch,
  pickFiles,
  pickFolder
}: EditorProps<PhotosInput> & { pickFiles: PickFiles; pickFolder?: () => Promise<string[]> }) {
  return (
    <div className="flex flex-col gap-3">
      <FileListEditor
        paths={input.paths}
        onChange={(paths) => patch({ paths })}
        addLabel="Thêm ảnh…"
        onAdd={async () => {
          const added = await pickFiles('image')
          if (added.length) patch({ paths: [...input.paths, ...added] })
        }}
        extraAction={
          pickFolder
            ? {
                label: 'Thư mục…',
                title: 'Thêm mọi ảnh trong một thư mục',
                icon: <FolderOpen size={13} />,
                onClick: async () => {
                  const added = await pickFolder()
                  if (added.length) patch({ paths: [...input.paths, ...added] })
                }
              }
            : undefined
        }
      />
      <div className="grid grid-cols-2 gap-3">
        <NumField label="Mỗi ảnh hiện" value={input.intervalSec} min={0.5} max={600} step={0.5} suffix="giây" onChange={(intervalSec) => patch({ intervalSec, fadeSec: Math.min(input.fadeSec, intervalSec) })} />
        <NumField label="Thời gian chuyển mờ" value={input.fadeSec} min={0} max={input.intervalSec} step={0.1} suffix="giây" onChange={(fadeSec) => patch({ fadeSec })} />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button className="btn" disabled={input.paths.length === 0} onClick={() => patch({ playing: !input.playing })}>
          {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <button className="btn" disabled={input.paths.length === 0} onClick={() => patch({ restartToken: input.restartToken + 1, playing: true })}>
          <RotateCcw size={14} /> Từ đầu
        </button>
        <Check label="Lặp lại" checked={input.loop} onChange={(loop) => patch({ loop })} />
        <Check label="Xáo trộn" checked={input.shuffle} onChange={(shuffle) => patch({ shuffle })} />
      </div>
    </div>
  )
}
