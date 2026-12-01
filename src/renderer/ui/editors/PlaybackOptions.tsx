import { Check } from './fields'

interface Opts {
  autoPlay: boolean
  autoPause: boolean
  autoRestart: boolean
}

/** Tuỳ chọn tự phát / tự dừng theo Program (video và danh sách phát). */
export function PlaybackOptions({ input, patch }: { input: Opts; patch: (p: Partial<Opts>) => void }) {
  return (
    <fieldset className="flex flex-col gap-1 rounded border border-line p-2">
      <legend className="px-1 text-[11px] text-mute">Phát theo Program</legend>
      <Check label="Tự phát khi lên Program" checked={input.autoPlay} onChange={(autoPlay) => patch({ autoPlay })} />
      <Check label="Tự dừng khi rời Program" checked={input.autoPause} onChange={(autoPause) => patch({ autoPause })} />
      <Check label="Phát lại từ đầu mỗi lần lên Program" checked={input.autoRestart} onChange={(autoRestart) => patch({ autoRestart })} />
      <p className="text-[11px] text-mute">Phát bắt đầu ngay khi transition bắt đầu. Nút Phát/Dừng thủ công luôn dùng được (vd. phát thử ở Preview).</p>
    </fieldset>
  )
}
