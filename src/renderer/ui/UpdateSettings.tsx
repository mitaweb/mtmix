import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { formatMegabytes, progressPercent, type InstallKind, type UpdateInfo } from '@shared/update'
import { api } from '../bridge'
import { installGuards } from '../store/updateGuard'
import { useUpdater } from '../store/updater'
import { useStore } from '../store/useStore'

const KIND_LABEL: Record<InstallKind, string> = {
  installer: 'Bản cài đặt',
  portable: 'Bản giải nén',
  dev: 'Bản phát triển (chạy từ mã nguồn)'
}

type Guard = null | { step: 'save' } | { step: 'outputs'; warning: string }

function Notes({ info }: { info: UpdateInfo }) {
  if (info.notes.length === 0) return <p className="text-[12px] text-mute">Không có ghi chú phát hành.</p>
  // Chỉ render văn bản thuần (đã làm sạch trong shared/update); React tự escape, không dùng dangerouslySetInnerHTML.
  return (
    <div className="max-h-40 select-text overflow-auto rounded border border-line bg-bg p-2 text-[12px] leading-5" tabIndex={0} aria-label="Ghi chú phát hành">
      {info.notes.map((l, i) =>
        l.kind === 'heading' ? (
          <p key={i} className="mt-1 font-semibold first:mt-0">
            {l.text}
          </p>
        ) : l.kind === 'item' ? (
          <p key={i} className="flex gap-1.5 text-mute">
            <span aria-hidden>•</span>
            <span>{l.text}</span>
          </p>
        ) : (
          <p key={i} className="text-mute">
            {l.text}
          </p>
        )
      )}
    </div>
  )
}

export function UpdateSettings({ autoCheck, onAutoCheck }: { autoCheck: boolean; onAutoCheck: (v: boolean) => void }) {
  const info = useUpdater((s) => s.info)
  const state = useUpdater((s) => s.state)
  const [guard, setGuard] = useState<Guard>(null)
  const [installError, setInstallError] = useState<string | null>(null)
  const dev = info?.installKind === 'dev'

  const runInstall = async (): Promise<void> => {
    setGuard(null)
    const r = await api.updater.install()
    if (!r.ok) setInstallError(r.error ?? 'Không thể khởi động bước cài đặt.')
  }

  /** Thứ tự: dự án chưa lưu → Ghi/Stream đang chạy → cài. `saved` = đã qua bước lưu. */
  const startInstall = async (saved: boolean): Promise<void> => {
    setInstallError(null)
    const s = useStore.getState()
    const g = installGuards({ dirty: s.dirty, record: s.outputs.record.status, stream: s.outputs.stream.status })
    if (g.needsSave && !saved) return setGuard({ step: 'save' })
    if (g.warning) return setGuard({ step: 'outputs', warning: g.warning })
    await runInstall()
  }

  const saveThenContinue = async (): Promise<void> => {
    await useStore.getState().saveProject()
    if (useStore.getState().dirty) return // người dùng huỷ hộp thoại lưu: ở lại
    await startInstall(true)
  }

  const busy = state.phase === 'checking' || state.phase === 'downloading' || state.phase === 'preparing'
  const pct = state.phase === 'downloading' ? progressPercent(state.received, state.total) : null

  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
        <dt className="text-mute">Phiên bản hiện tại</dt>
        <dd className="font-medium">{info ? info.currentVersion : '…'}</dd>
        <dt className="text-mute">Kiểu cài đặt</dt>
        <dd>{info ? KIND_LABEL[info.installKind] : '…'}</dd>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" disabled={busy || state.phase === 'ready' || dev} onClick={() => void api.updater.check()}>
          {state.phase === 'checking' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Kiểm tra cập nhật
        </button>
        {state.phase === 'checking' && <span className="text-[12px] text-mute">Đang kiểm tra…</span>}
        {dev && <span className="text-[12px] text-mute">Bản chạy từ mã nguồn không tự cập nhật.</span>}
      </div>

      {state.phase === 'uptodate' && (
        <p className="flex items-center gap-1.5 text-[13px] text-preview">
          <CheckCircle2 size={15} aria-hidden /> Đã là bản mới nhất.
        </p>
      )}

      {state.phase === 'error' && (
        <p role="alert" className="flex items-start gap-1.5 rounded border border-program/60 p-2 text-[12px]">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-program" aria-hidden /> <span className="break-words">{state.message}</span>
        </p>
      )}

      {'info' in state && state.info && (
        <section className="flex flex-col gap-2 rounded border border-line p-3" aria-label="Bản cập nhật">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-[14px] font-semibold">MTMix {state.info.version}</span>
            <span className="text-[12px] text-mute">
              {state.info.publishedAt && !Number.isNaN(Date.parse(state.info.publishedAt)) ? new Date(state.info.publishedAt).toLocaleDateString('vi-VN') : ''}
              {state.info.size > 0 ? ` · ${formatMegabytes(state.info.size)}` : ''}
            </span>
          </div>
          <Notes info={state.info} />

          {state.phase === 'available' && (
            <div>
              <button className="btn btn-accent" onClick={() => void api.updater.download()}>
                <Download size={14} /> Cập nhật ngay
              </button>
            </div>
          )}

          {state.phase === 'error' && (
            <div>
              <button className="btn btn-accent" onClick={() => void api.updater.download()}>
                <RefreshCw size={14} /> Thử lại
              </button>
            </div>
          )}

          {state.phase === 'downloading' && (
            <div className="flex flex-col gap-1">
              <div
                role="progressbar"
                aria-label="Tiến độ tải"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? undefined}
                className="h-2 overflow-hidden rounded bg-bg"
              >
                <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${pct ?? 0}%` }} />
              </div>
              <div className="flex items-center justify-between text-[12px] text-mute">
                <span>
                  {pct ?? 0}% — {formatMegabytes(state.received)} / {formatMegabytes(state.total)}
                </span>
                <button className="btn !min-h-0 !py-0.5" onClick={() => api.updater.cancel()}>
                  Huỷ
                </button>
              </div>
            </div>
          )}

          {state.phase === 'preparing' && (
            <p className="flex items-center gap-1.5 text-[12px] text-mute">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Đang giải nén và kiểm tra bản cập nhật…
            </p>
          )}

          {state.phase === 'ready' && (
            <div className="flex flex-col gap-2">
              <p className="flex items-center gap-1.5 text-[12px] text-preview">
                <CheckCircle2 size={14} aria-hidden /> Đã tải xong. MTMix sẽ đóng và mở lại ngay sau khi bấm nút bên dưới.
              </p>
              {guard?.step === 'save' && (
                <div role="alertdialog" aria-label="Dự án chưa lưu" className="flex flex-col gap-2 rounded border border-warn/60 p-2 text-[12px]">
                  <span>Dự án hiện tại có thay đổi chưa lưu. Lưu trước khi cập nhật?</span>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-accent" onClick={() => void saveThenContinue()}>
                      Lưu và tiếp tục
                    </button>
                    <button className="btn" onClick={() => void startInstall(true)}>
                      Không lưu
                    </button>
                    <button className="btn" onClick={() => setGuard(null)}>
                      Huỷ
                    </button>
                  </div>
                </div>
              )}
              {guard?.step === 'outputs' && (
                <div role="alertdialog" aria-label="Đang ghi hoặc stream" className="flex flex-col gap-2 rounded border border-program/60 p-2 text-[12px]">
                  <span>{guard.warning}</span>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-accent" onClick={() => void runInstall()}>
                      Vẫn cập nhật
                    </button>
                    <button className="btn" onClick={() => setGuard(null)}>
                      Huỷ
                    </button>
                  </div>
                </div>
              )}
              {installError && (
                <p role="alert" className="text-[12px] text-program">
                  {installError}
                </p>
              )}
              {guard === null && (
                <div>
                  <button className="btn btn-accent" onClick={() => void startInstall(false)}>
                    <RotateCw size={14} /> Khởi động lại để hoàn tất
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <label className="mt-1 flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={autoCheck} onChange={(e) => onAutoCheck(e.target.checked)} />
        Tự kiểm tra cập nhật khi mở app
      </label>
      <p className="text-[11px] text-mute">Bản cập nhật lấy từ GitHub Releases (github.com/mitaweb/mtmix). MTMix không bao giờ tự cài khi bạn chưa bấm nút.</p>
    </div>
  )
}
