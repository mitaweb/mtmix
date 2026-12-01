import { ExternalLink, FileCode2, RefreshCw } from 'lucide-react'
import { browserAutoReload, isLocalFileUrl, type BrowserInput } from '@shared/remoteInputs'
import { remoteApi } from '../../../engine/sources/remote/remoteApi'
import { DeferredInput, Field } from './fields'

type Patch = (p: Partial<BrowserInput>) => void

export function BrowserFields({ input, patch }: { input: BrowserInput; patch: Patch }) {
  const api = remoteApi()
  const local = isLocalFileUrl(input.url)
  const pickHtml = async (): Promise<void> => {
    const path = await api?.browser.pickHtml()
    if (path) patch({ url: path })
  }
  const num = (key: 'width' | 'height' | 'fps') => (v: string) => patch({ [key]: Number(v) })
  return (
    <>
      <div>
        <span className="label">Địa chỉ trang web hoặc tệp HTML</span>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <DeferredInput value={input.url} onCommit={(url) => patch({ url })} placeholder="https://… hoặc C:\thư-mục\trang.html" ariaLabel="Địa chỉ trang web" />
          </div>
          <button type="button" className="btn shrink-0" disabled={!api} onClick={() => void pickHtml()} title="Chọn tệp .html/.htm trên máy">
            <FileCode2 size={13} /> Chọn tệp HTML…
          </button>
        </div>
        {local && (
          <span className="mt-1 block text-[11px] text-mute">
            Tệp cục bộ: CSS, JS, ảnh, font, video đi kèm (cùng thư mục hoặc thư mục con) được tải bình thường.
          </span>
        )}
      </div>
      {local && (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={browserAutoReload(input)} onChange={(e) => patch({ autoReload: e.target.checked })} /> Tự tải lại khi tệp thay đổi
        </label>
      )}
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
      <p className="text-[12px] text-mute">Âm thanh của trang được đưa vào bộ trộn (kéo thanh âm lượng để chỉnh). Cửa sổ “Tương tác” dùng chung phiên đăng nhập với nguồn này.</p>
    </>
  )
}
