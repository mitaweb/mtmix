import { useSyncExternalStore } from 'react'
import { defaultStreamInput, detectProtocol, maskStreamUrl, type StreamInput, type StreamProtocol, type StreamStatus } from '@shared/remoteInputs'
import { getStreamStatus, subscribeStreamStatuses } from '../../../engine/sources/remote/remoteApi'
import { DeferredInput, Field } from './fields'

type Patch = (p: Partial<StreamInput>) => void

const PROTOCOLS: Array<{ value: StreamProtocol; label: string; placeholder: string }> = [
  { value: 'rtmp', label: 'RTMP', placeholder: 'rtmp://máy-chủ/live/khoá' },
  { value: 'srt', label: 'SRT', placeholder: 'srt://địa-chỉ:9000' },
  { value: 'rtsp', label: 'RTSP (camera IP)', placeholder: 'rtsp://tên:mật-khẩu@192.168.1.10/stream1' },
  { value: 'hls', label: 'HLS (.m3u8)', placeholder: 'https://máy-chủ/live/index.m3u8' },
  { value: 'udp', label: 'UDP (MPEG-TS)', placeholder: 'udp://@:5000' },
  { value: 'http', label: 'HTTP-TS', placeholder: 'http://máy-chủ/stream.ts' }
]

const STATUS_LABEL: Record<StreamStatus['status'], { text: string; cls: string }> = {
  idle: { text: 'Chưa chạy', cls: 'bg-panel2 text-mute' },
  connecting: { text: 'Đang kết nối', cls: 'bg-warn/20 text-warn' },
  live: { text: 'Đang nhận tín hiệu', cls: 'bg-preview/20 text-preview' },
  reconnecting: { text: 'Đang kết nối lại', cls: 'bg-warn/20 text-warn' },
  error: { text: 'Lỗi', cls: 'bg-program/20 text-program' }
}

function useStatus(id: string): StreamStatus | undefined {
  return useSyncExternalStore(subscribeStreamStatuses, () => getStreamStatus(id))
}

export function StreamFields({ input, patch }: { input: StreamInput; patch: Patch }) {
  const status = useStatus(input.id)
  const canListen = input.protocol === 'rtmp' || input.protocol === 'srt'
  const proto = PROTOCOLS.find((p) => p.value === input.protocol) ?? PROTOCOLS[0]
  const defaults = defaultStreamInput(input.id)

  const setProtocol = (protocol: StreamProtocol): void => {
    const listenable = protocol === 'rtmp' || protocol === 'srt'
    patch({
      protocol,
      mode: listenable ? input.mode : 'pull',
      listenPort: protocol === 'srt' ? 9000 : protocol === 'rtmp' ? defaults.listenPort : input.listenPort
    })
  }
  const setUrl = (url: string): void => {
    const detected = detectProtocol(url)
    if (detected && detected !== input.protocol) {
      const listenable = detected === 'rtmp' || detected === 'srt'
      patch({ url, protocol: detected, mode: listenable ? input.mode : 'pull' })
    } else patch({ url })
  }

  return (
    <>
      <Field label="Giao thức">
        <select className="field" value={input.protocol} onChange={(e) => setProtocol(e.target.value as StreamProtocol)}>
          {PROTOCOLS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>

      {canListen && (
        <fieldset className="flex gap-4 text-[13px]">
          <legend className="label">Chế độ</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name={`mode-${input.id}`} checked={input.mode === 'listen'} onChange={() => patch({ mode: 'listen' })} />
            Chờ nguồn đẩy tới (listen)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name={`mode-${input.id}`} checked={input.mode === 'pull'} onChange={() => patch({ mode: 'pull' })} />
            {input.protocol === 'srt' ? 'Kết nối tới nguồn (caller)' : 'Kéo từ URL'}
          </label>
        </fieldset>
      )}

      {input.mode === 'pull' ? (
        <Field label="URL luồng">
          <DeferredInput value={input.url} onCommit={setUrl} placeholder={proto.placeholder} ariaLabel="URL luồng" />
        </Field>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Field label="Cổng chờ">
            <DeferredInput type="number" min={1} max={65535} value={String(input.listenPort)} onCommit={(v) => patch({ listenPort: Number(v) })} ariaLabel="Cổng chờ" />
          </Field>
          {input.protocol === 'rtmp' && (
            <>
              <Field label="Ứng dụng">
                <DeferredInput value={input.listenApp} onCommit={(v) => patch({ listenApp: v })} ariaLabel="Ứng dụng RTMP" />
              </Field>
              <Field label="Khoá luồng">
                <DeferredInput value={input.streamKey} onCommit={(v) => patch({ streamKey: v })} ariaLabel="Khoá luồng" />
              </Field>
            </>
          )}
        </div>
      )}
      {input.mode === 'listen' && (
        <p className="text-[12px] text-mute">
          {input.protocol === 'rtmp'
            ? `Phần mềm phát (OBS, vMix, camera) đẩy tới: rtmp://<IP máy này>:${input.listenPort}/${input.listenApp}/${input.streamKey}`
            : `Phần mềm phát đẩy tới: srt://<IP máy này>:${input.listenPort} (chế độ caller)`}
        </p>
      )}

      {input.protocol === 'srt' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Độ trễ SRT (ms)">
            <DeferredInput type="number" min={0} max={60000} value={String(input.latencyMs)} onCommit={(v) => patch({ latencyMs: Number(v) })} ariaLabel="Độ trễ SRT" />
          </Field>
          <Field label="Mật khẩu (để trống = không mã hoá)" hint="10–64 ký tự">
            <DeferredInput type="password" value={input.passphrase} onCommit={(v) => patch({ passphrase: v })} ariaLabel="Mật khẩu SRT" />
          </Field>
        </div>
      )}

      {input.protocol === 'rtsp' && (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={input.rtspTcp} onChange={(e) => patch({ rtspTcp: e.target.checked })} /> Dùng TCP (ổn định hơn UDP)
        </label>
      )}

      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={input.reconnect} onChange={(e) => patch({ reconnect: e.target.checked })} /> Tự kết nối lại khi mất tín hiệu
      </label>

      <div className="rounded border border-line bg-bg p-2" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className="label !mb-0">Trạng thái</span>
          <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_LABEL[status?.status ?? 'idle'].cls}`}>
            {STATUS_LABEL[status?.status ?? 'idle'].text}
            {status?.status === 'reconnecting' && status.attempt > 0 ? ` (lần ${status.attempt})` : ''}
          </span>
          {input.mode === 'pull' && input.url && <span className="truncate text-[11px] text-mute">{maskStreamUrl(input.url)}</span>}
        </div>
        {status?.error && <p className="mt-1 break-words text-[12px] text-program">{status.error}</p>}
        {status && status.logTail.length > 0 && (
          <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-snug text-mute">{status.logTail.slice(-8).join('\n')}</pre>
        )}
      </div>
    </>
  )
}
