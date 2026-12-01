import { Pause, Play, RotateCcw } from 'lucide-react'
import type { AnimatedImageInput } from '@shared/inputKinds2'
import { FileListEditor } from './FileListEditor'
import { Check, Field, NumField, type EditorProps, type PickFiles } from './fields'

/** GIF / APNG / WebP động, hoặc chuỗi ảnh PNG theo thứ tự ở một fps cố định. */
export function AnimatedImageEditor({ input, patch, pickFiles }: EditorProps<AnimatedImageInput> & { pickFiles: PickFiles }) {
  return (
    <div className="flex flex-col gap-3">
      <Field label="Kiểu">
        <select className="field" value={input.mode} onChange={(e) => patch({ mode: e.target.value as AnimatedImageInput['mode'] })}>
          <option value="animated">Ảnh động (GIF, APNG, WebP)</option>
          <option value="sequence">Chuỗi ảnh (PNG theo thứ tự)</option>
        </select>
      </Field>
      {input.mode === 'animated' ? (
        <Field label="Tệp ảnh động">
          <div className="flex gap-2">
            <input className="field" readOnly value={input.path} title={input.path} placeholder="Chưa chọn tệp" />
            <button
              type="button"
              className="btn shrink-0"
              onClick={async () => {
                const [path] = await pickFiles('image')
                if (path) patch({ path })
              }}
            >
              Đổi tệp…
            </button>
          </div>
        </Field>
      ) : (
        <>
          <FileListEditor
            paths={input.paths}
            onChange={(paths) => patch({ paths })}
            addLabel="Thêm ảnh…"
            onAdd={async () => {
              const added = await pickFiles('image')
              // Hộp thoại có thể trả theo thứ tự chọn; sắp theo tên để khung đúng thứ tự.
              if (added.length) patch({ paths: [...input.paths, ...added.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))] })
            }}
          />
          <NumField label="Tốc độ" value={input.fps} min={1} max={120} step={1} suffix="khung/giây" onChange={(fps) => patch({ fps })} />
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" onClick={() => patch({ playing: !input.playing })}>
          {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <button className="btn" onClick={() => patch({ restartToken: input.restartToken + 1, playing: true })}>
          <RotateCcw size={14} /> Từ đầu
        </button>
        <Check label="Lặp lại" checked={input.loop} onChange={(loop) => patch({ loop })} />
      </div>
    </div>
  )
}
