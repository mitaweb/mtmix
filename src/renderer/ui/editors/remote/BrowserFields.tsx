import { ExternalLink, RefreshCw } from 'lucide-react'
import type { BrowserInput } from '@shared/remoteInputs'
import { remoteApi } from '../../../engine/sources/remote/remoteApi'
import { DeferredInput, Field } from './fields'

type Patch = (p: Partial<BrowserInput>) => void

export function BrowserFields({ input, patch }: { input: BrowserInput; patch: Patch }) {
  const api = remoteApi()
  const num = (key: 'width' | 'height' | 'fps') => (v: string) => patch({ [key]: Number(v) })
  return (
    <>
      <Field label="Địa chỉ trang web">
        <DeferredInput value={input.url} onCommit={(url) => patch({ url })} placeholder="https://…" ariaLabel="Địa chỉ trang web" />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Rộng (px)">
          <DeferredInput type="number" min={64} max={3840} value={String(input.width)} onCommit={num('width')} ariaLabel="Chiều rộng" />
        </Field>
        <Field label="Cao (px)">
          <DeferredInput type="number" min={64} max={3840} value={String(input.height)} onCommit={num('height')} ariaLabel="Chiều cao" />
        </Field>
        <Field label="Khung hình/giây">
          <DeferredInput type="number" min={1} max={60} value={String(input.fps)} onCommit={num('fps')} ariaLabel="Khung hình mỗi giây" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={input.transparent} onChange={(e) => patch({ transparent: e.target.checked })} /> Nền trong suốt (cho trang có nền trong)
      </label>
      <Field label="CSS tuỳ chỉnh" hint="Chèn vào mỗi lần tải trang, ví dụ ẩn thanh cuộn: ::-webkit-scrollbar { display: none }">
        <DeferredInput multiline value={input.css} onCommit={(css) => patch({ css })} placeholder="body { zoom: 1.2 }" ariaLabel="CSS tuỳ chỉnh" />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={!api} onClick={() => void api?.browser.reload(input.id)}>
          <RefreshCw size={13} /> Tải lại trang
        </button>
        <button type="button" className="btn" disabled={!api} onClick={() => void api?.browser.interact(input.id)} title="Mở cùng trang trong cửa sổ thường để đăng nhập, bấm nút…">
          <ExternalLink size={13} /> Tương tác
        </button>
      </div>
      <p className="text-[12px] text-mute">Âm thanh của trang web chưa được đưa vào bộ trộn (chỉ lấy hình). Cửa sổ “Tương tác” dùng chung phiên đăng nhập với nguồn này.</p>
    </>
  )
}
