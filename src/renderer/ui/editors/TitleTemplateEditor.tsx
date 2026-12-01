import { Pause, Play, RotateCcw } from 'lucide-react'
import { defaultTitleTemplate, type ClockFormat, type TitleTemplateInput, type TitleTemplateKind } from '@shared/inputKinds2'
import { Check, ColorField, Field, NumField, type EditorProps } from './fields'

const TEMPLATE_LABELS: Record<TitleTemplateKind, string> = {
  ticker: 'Chữ chạy (ticker)',
  clock: 'Đồng hồ',
  countdown: 'Đếm ngược',
  scoreboard: 'Bảng tỉ số'
}

const CLOCK_FORMATS: { value: ClockFormat; label: string }[] = [
  { value: 'HH:mm:ss', label: '24 giờ, có giây (HH:mm:ss)' },
  { value: 'HH:mm', label: '24 giờ (HH:mm)' },
  { value: 'hh:mm:ss A', label: '12 giờ, có giây (hh:mm:ss AM/PM)' },
  { value: 'hh:mm A', label: '12 giờ (hh:mm AM/PM)' }
]

const UTC_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Múi giờ của máy' },
  { value: 0, label: 'UTC' },
  { value: 420, label: 'UTC+7 (Việt Nam)' },
  { value: 480, label: 'UTC+8' },
  { value: 540, label: 'UTC+9' },
  { value: -300, label: 'UTC-5' },
  { value: -480, label: 'UTC-8' }
]

type AnyPatch = (p: Partial<TitleTemplateInput>) => void

/** Mẫu tiêu đề động: ticker / đồng hồ / đếm ngược / bảng tỉ số. */
export function TitleTemplateEditor({ input, patch }: EditorProps<TitleTemplateInput>) {
  const p = patch as AnyPatch
  const changeTemplate = (t: TitleTemplateKind): void => {
    if (t === input.template) return
    // Đổi mẫu: lấy mặc định của mẫu mới, giữ id/tên/âm thanh của input.
    const { id: _id, name: _name, audio: _audio, ...rest } = defaultTitleTemplate(t, input.id, input.name)
    void _id
    void _name
    void _audio
    p(rest)
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label="Mẫu">
        <select className="field" value={input.template} onChange={(e) => changeTemplate(e.target.value as TitleTemplateKind)}>
          {(Object.keys(TEMPLATE_LABELS) as TitleTemplateKind[]).map((k) => (
            <option key={k} value={k}>
              {TEMPLATE_LABELS[k]}
            </option>
          ))}
        </select>
      </Field>

      {input.template === 'ticker' && (
        <>
          <Field label="Nội dung chạy">
            <textarea className="field min-h-16 resize-y" value={input.text} onChange={(e) => p({ text: e.target.value })} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <NumField label="Tốc độ" value={input.speedPxPerSec} min={10} max={1000} step={10} suffix="px/giây" onChange={(speedPxPerSec) => p({ speedPxPerSec })} />
            <NumField label="Cao thanh" value={Math.round(input.barHeight * 100)} min={4} max={20} step={1} suffix="%" onChange={(v) => p({ barHeight: v / 100 })} />
            <Field label="Vị trí">
              <select className="field" value={input.position} onChange={(e) => p({ position: e.target.value as 'top' | 'bottom' })}>
                <option value="bottom">Phía dưới</option>
                <option value="top">Phía trên</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button className="btn" onClick={() => p({ playing: !input.playing })}>
              {input.playing ? <Pause size={14} /> : <Play size={14} />} {input.playing ? 'Tạm dừng' : 'Chạy'}
            </button>
            <Check label="Hiện thanh nền" checked={input.showBar} onChange={(showBar) => p({ showBar })} />
          </div>
        </>
      )}

      {input.template === 'clock' && (
        <>
          <Field label="Định dạng">
            <select className="field" value={input.format} onChange={(e) => p({ format: e.target.value as ClockFormat })}>
              {CLOCK_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Múi giờ">
            <select className="field" value={input.utcOffsetMinutes === null ? '' : String(input.utcOffsetMinutes)} onChange={(e) => p({ utcOffsetMinutes: e.target.value === '' ? null : Number(e.target.value) })}>
              {UTC_OPTIONS.map((o) => (
                <option key={String(o.value)} value={o.value === null ? '' : String(o.value)}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Check label="Hiện nền sau chữ" checked={input.showBackground} onChange={(showBackground) => p({ showBackground })} />
        </>
      )}

      {input.template === 'countdown' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Thời lượng" value={Math.floor(input.durationSec / 60)} min={0} max={999} suffix="phút" onChange={(m) => p({ durationSec: m * 60 + (input.durationSec % 60) })} />
            <NumField label="Giây lẻ" value={input.durationSec % 60} min={0} max={59} suffix="giây" onChange={(s) => p({ durationSec: Math.floor(input.durationSec / 60) * 60 + s })} />
          </div>
          <Field label="Nhãn (tuỳ chọn)">
            <input className="field" value={input.label} onChange={(e) => p({ label: e.target.value })} placeholder="Ví dụ: Phát sóng sau" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="Đổi màu khi còn dưới" value={input.warnBelowSec} min={0} max={600} suffix="giây" onChange={(warnBelowSec) => p({ warnBelowSec })} />
            <ColorField label="Màu cảnh báo" value={input.warnColor} onChange={(warnColor) => p({ warnColor })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-accent" onClick={() => p({ running: !input.running })}>
              {input.running ? <Pause size={14} /> : <Play size={14} />} {input.running ? 'Tạm dừng' : 'Bắt đầu'}
            </button>
            <button className="btn" onClick={() => p({ running: false, resetToken: input.resetToken + 1 })}>
              <RotateCcw size={14} /> Đặt lại
            </button>
          </div>
        </>
      )}

      {input.template === 'scoreboard' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Đội nhà">
              <input className="field" value={input.homeName} onChange={(e) => p({ homeName: e.target.value })} />
            </Field>
            <Field label="Đội khách">
              <input className="field" value={input.awayName} onChange={(e) => p({ awayName: e.target.value })} />
            </Field>
            <ScoreStepper label="Điểm đội nhà" value={input.homeScore} onChange={(homeScore) => p({ homeScore })} />
            <ScoreStepper label="Điểm đội khách" value={input.awayScore} onChange={(awayScore) => p({ awayScore })} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Hiệp / phần">
              <input className="field" value={input.period} onChange={(e) => p({ period: e.target.value })} />
            </Field>
            <Field label="Đồng hồ">
              <select className="field" value={input.clockMode} onChange={(e) => p({ clockMode: e.target.value as 'up' | 'down' })}>
                <option value="up">Đếm lên</option>
                <option value="down">Đếm xuống</option>
              </select>
            </Field>
            <NumField label="Giá trị ban đầu" value={Math.floor(input.clockStartSec / 60)} min={0} max={999} suffix="phút" onChange={(m) => p({ clockStartSec: m * 60 })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-accent" onClick={() => p({ clockRunning: !input.clockRunning })}>
              {input.clockRunning ? <Pause size={14} /> : <Play size={14} />} {input.clockRunning ? 'Dừng đồng hồ' : 'Chạy đồng hồ'}
            </button>
            <button className="btn" onClick={() => p({ clockRunning: false, clockResetToken: input.clockResetToken + 1 })}>
              <RotateCcw size={14} /> Đặt lại đồng hồ
            </button>
          </div>
        </>
      )}

      <div className="grid grid-cols-3 gap-3">
        <ColorField label="Màu chữ" value={input.textColor} onChange={(textColor) => p({ textColor })} />
        <ColorField label="Màu nền" value={input.backgroundColor} onChange={(backgroundColor) => p({ backgroundColor })} />
        {input.template === 'scoreboard' && <ColorField label="Màu ô điểm" value={input.accentColor} onChange={(accentColor) => p({ accentColor })} />}
      </div>
    </div>
  )
}

function ScoreStepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-1.5">
        <button type="button" className="btn !px-3" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${label}: giảm 1`} title="Giảm 1">
          −
        </button>
        <input className="field text-center tabular-nums" type="number" min={0} value={value} onChange={(e) => Number.isFinite(e.target.valueAsNumber) && onChange(Math.max(0, Math.floor(e.target.valueAsNumber)))} aria-label={label} />
        <button type="button" className="btn !px-3" onClick={() => onChange(value + 1)} aria-label={`${label}: tăng 1`} title="Tăng 1">
          +
        </button>
      </div>
    </Field>
  )
}
