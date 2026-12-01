import { AlertTriangle, Download, Keyboard, Plus, RotateCcw, Search, Trash2, Upload } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ACTIONS,
  ACTION_BY_ID,
  ACTION_GROUPS,
  UNKNOWN_INPUT,
  assignBinding,
  bindingProblem,
  cloneDefaultBindings,
  conflictingBindings,
  describeBinding,
  eventToKeys,
  findConflicts,
  formatKeyParts,
  formatKeys,
  isGlobalAllowed,
  isReservedKeys,
  keepOnly,
  mergeImported,
  parseShortcutsFile,
  serializeShortcuts,
  type ActionDef,
  type ActionId,
  type Binding,
  type ImportConflict
} from '@shared/shortcuts'
import type { GlobalShortcutIssue, InputConfig } from '@shared/types'
import { api } from '../bridge'

interface Props {
  bindings: Binding[]
  inputs: InputConfig[]
  issues: GlobalShortcutIssue[]
  onChange: (next: Binding[]) => void
}

const newId = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)

function Keycaps({ keys }: { keys: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {formatKeyParts(keys).map((p, i) => (
        <kbd key={i} className="rounded border border-line bg-bg px-1.5 py-0.5 text-[11px] font-semibold leading-none text-ink">
          {p}
        </kbd>
      ))}
    </span>
  )
}

/** Nút ghi một tổ hợp phím: bấm rồi nhấn phím; Esc huỷ. Tạm huỷ phím toàn cục để bắt được chính tổ hợp đó. */
function RecordButton({ keys, label, onRecorded, className = '' }: { keys?: string; label: string; onRecorded: (keys: string) => void; className?: string }) {
  const [recording, setRecording] = useState(false)
  const [live, setLive] = useState('')
  const [error, setError] = useState('')
  const cb = useRef(onRecorded)
  cb.current = onRecorded

  useEffect(() => {
    if (!recording) return
    api.shortcuts.setSuspended(true)
    const onDown = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        setRecording(false)
        return
      }
      const k = eventToKeys(e)
      if (!k) {
        setLive([e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win'].filter(Boolean).join('+'))
        return
      }
      if (isReservedKeys(k)) {
        setError(`${formatKeys(k)} dành cho hệ thống, hãy chọn tổ hợp khác.`)
        return
      }
      setRecording(false)
      cb.current(k)
    }
    window.addEventListener('keydown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      api.shortcuts.setSuspended(false)
    }
  }, [recording])

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        aria-label={label}
        title={recording ? 'Bấm tổ hợp phím, Esc để huỷ' : label}
        aria-pressed={recording}
        className={`btn min-w-[132px] justify-start ${recording ? '!border-accent !text-accent' : ''} ${className}`}
        onClick={() => {
          setError('')
          setLive('')
          setRecording((r) => !r)
        }}
        onBlur={() => setRecording(false)}
      >
        {recording ? (
          <span className="motion-safe:animate-pulse">{live ? `${live}+…` : 'Bấm phím…'}</span>
        ) : keys ? (
          <Keycaps keys={keys} />
        ) : (
          <>
            <Keyboard size={13} aria-hidden /> Bấm phím…
          </>
        )}
      </button>
      {recording && <span className="text-[11px] text-mute">Esc để huỷ</span>}
      {error && (
        <span role="alert" className="text-[11px] text-program">
          {error}
        </span>
      )}
    </span>
  )
}

function ActionSelect({ value, onChange, id, label }: { value: ActionId; onChange: (a: ActionId) => void; id?: string; label: string }) {
  const byGroup = useMemo(() => ACTION_GROUPS.map((g) => ({ g, items: ACTIONS.filter((a) => a.group === g) })), [])
  return (
    <select id={id} aria-label={label} className="field !py-1 text-[12px]" value={value} onChange={(e) => onChange(e.target.value as ActionId)}>
      {byGroup.map(({ g, items }) => (
        <optgroup key={g} label={g}>
          {items.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

function InputSelect({ inputs, value, onChange, label }: { inputs: InputConfig[]; value: string | undefined; onChange: (id: string) => void; label: string }) {
  const missing = !!value && !inputs.some((i) => i.id === value)
  return (
    <select aria-label={label} className={`field !py-1 text-[12px] ${missing ? '!border-program !text-program' : ''}`} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Chọn input…</option>}
      {missing && <option value={value}>{UNKNOWN_INPUT}</option>}
      {inputs.map((i, n) => (
        <option key={i.id} value={i.id}>
          {n + 1}. {i.name}
        </option>
      ))}
    </select>
  )
}

function ValueInput({ spec, value, onChange, label }: { spec: NonNullable<ActionDef['value']>; value: number | undefined; onChange: (v: number) => void; label: string }) {
  return (
    <label className="inline-flex items-center gap-1 text-[11px] text-mute">
      <span>{spec.label}</span>
      <input
        type="number"
        aria-label={label}
        className="field !w-16 !py-1 text-[12px]"
        min={spec.min}
        max={spec.max}
        value={value ?? spec.def}
        onChange={(e) => onChange(Math.min(spec.max, Math.max(spec.min, Math.round(Number(e.target.value) || spec.def))))}
      />
    </label>
  )
}

interface Prompt {
  target: 'add' | string
  keys: string
}

export function ShortcutsSettings({ bindings, inputs, issues, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [importPrompt, setImportPrompt] = useState<{ imported: Binding[]; conflicts: ImportConflict[] } | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [draft, setDraft] = useState<{ keys?: string; action: ActionId; inputRef?: string; value?: number; global: boolean; confirmed: boolean }>({
    action: 'fadeInput',
    global: false,
    confirmed: false
  })
  const searchId = useId()

  const inputName = (id: string): string | undefined => inputs.find((i) => i.id === id)?.name
  const conflicts = useMemo(() => findConflicts(bindings), [bindings])
  const issueById = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return bindings
    return bindings.filter((b) => {
      const def = ACTION_BY_ID[b.action]
      const hay = [formatKeys(b.keys), b.keys, def?.label, def?.group, describeBinding(b, inputName)].join(' ').toLowerCase()
      return hay.includes(q)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bindings, query, inputs])

  const patchRow = (id: string, patch: Partial<Binding>): void => onChange(bindings.map((b) => (b.id === id ? { ...b, ...patch } : b)))

  const changeAction = (b: Binding, action: ActionId): void => {
    const def = ACTION_BY_ID[action]
    const next: Binding = { id: b.id, keys: b.keys, action }
    if (def.input) next.inputRef = b.inputRef ?? inputs[0]?.id
    if (def.value) next.value = b.value && b.value >= def.value.min && b.value <= def.value.max ? b.value : def.value.def
    if (b.global) next.global = true
    onChange(bindings.map((x) => (x.id === b.id ? next : x)))
  }

  const rerecord = (b: Binding, keys: string): void => {
    if (keys === b.keys) return
    if (conflictingBindings(bindings, keys, b.id).length > 0) setPrompt({ target: b.id, keys })
    else patchRow(b.id, { keys, ...(b.global && !isGlobalAllowed(keys) ? { global: false } : {}) })
  }

  const toggleGlobal = async (b: Binding, on: boolean): Promise<void> => {
    if (on) {
      const r = await api.shortcuts.probe(b.keys)
      if (!r.ok) {
        setNote({ tone: 'warn', text: `${formatKeys(b.keys)}: ${(r.reason ?? 'không đăng ký toàn cục được').replace(/[.]$/, '')}. Hãy chọn tổ hợp khác.` })
        return
      }
    }
    setNote(null)
    onChange(bindings.map((x) => (x.id === b.id ? (on ? { ...x, global: true } : { id: x.id, keys: x.keys, action: x.action, inputRef: x.inputRef, value: x.value }) : x)).map(stripUndefined))
  }

  const resolvePrompt = (overwrite: boolean): void => {
    const p = prompt
    setPrompt(null)
    if (!p || !overwrite) return
    if (p.target === 'add') {
      setDraft((d) => ({ ...d, keys: p.keys, confirmed: true, global: d.global && isGlobalAllowed(p.keys) }))
      return
    }
    const row = bindings.find((b) => b.id === p.target)
    if (!row) return
    const r = assignBinding(bindings, { ...row, keys: p.keys, ...(row.global && !isGlobalAllowed(p.keys) ? { global: false } : {}) }, 'overwrite')
    onChange(r.bindings)
    setNote({ tone: 'ok', text: `Đã ghi đè: ${formatKeys(p.keys)} giờ chạy “${describeBinding(row, inputName)}”.` })
  }

  const draftDef = ACTION_BY_ID[draft.action]
  const draftBinding: Binding | null = draft.keys
    ? { id: 'new', keys: draft.keys, action: draft.action, ...(draftDef.input ? { inputRef: draft.inputRef } : {}), ...(draftDef.value ? { value: draft.value ?? draftDef.value.def } : {}), ...(draft.global ? { global: true } : {}) }
    : null
  const draftProblem = !draft.keys ? 'Hãy bấm “Bấm phím…” để chọn tổ hợp phím.' : draftBinding ? bindingProblem(draftBinding) : null

  const addBinding = async (): Promise<void> => {
    if (!draftBinding || draftProblem) return
    if (draftBinding.global) {
      const r = await api.shortcuts.probe(draftBinding.keys)
      if (!r.ok) {
        setNote({ tone: 'warn', text: `${formatKeys(draftBinding.keys)}: ${(r.reason ?? 'không đăng ký toàn cục được').replace(/[.]$/, '')}. Bỏ chọn “Toàn cục” hoặc đổi phím.` })
        return
      }
    }
    const clash = conflictingBindings(bindings, draftBinding.keys)
    if (clash.length > 0 && !draft.confirmed) {
      setPrompt({ target: 'add', keys: draftBinding.keys })
      return
    }
    const r = assignBinding(bindings, { ...draftBinding, id: newId() }, 'overwrite')
    onChange(r.bindings)
    setNote({ tone: 'ok', text: r.removed.length > 0 ? `Đã thêm. Đã thay ${r.removed.length} phím tắt cũ dùng ${formatKeys(draftBinding.keys)}.` : 'Đã thêm phím tắt.' })
    setDraft({ action: draft.action, global: false, confirmed: false })
  }

  const doExport = async (): Promise<void> => {
    const path = await api.shortcuts.exportFile(serializeShortcuts(bindings))
    if (path) setNote({ tone: 'ok', text: `Đã xuất ${bindings.length} phím tắt: ${path}` })
  }

  const doImport = async (): Promise<void> => {
    const text = await api.shortcuts.importFile()
    if (text === null) return
    const r = parseShortcutsFile(text)
    if (!r.ok) {
      setNote({ tone: 'warn', text: r.error })
      return
    }
    const preview = mergeImported(bindings, r.bindings, 'overwrite')
    if (preview.conflicts.length === 0) {
      onChange(preview.bindings)
      setNote({ tone: 'ok', text: `Đã nhập ${preview.applied} phím tắt.` })
      return
    }
    setImportPrompt({ imported: r.bindings, conflicts: preview.conflicts })
  }

  const finishImport = (mode: 'overwrite' | 'skip' | 'cancel'): void => {
    const p = importPrompt
    setImportPrompt(null)
    if (!p || mode === 'cancel') return
    const r = mergeImported(bindings, p.imported, mode)
    onChange(r.bindings)
    setNote({ tone: 'ok', text: `Đã nhập ${r.applied} phím tắt${r.skipped > 0 ? `, bỏ qua ${r.skipped} phím trùng` : ''}.` })
  }

  const promptOwners = prompt ? conflictingBindings(bindings, prompt.keys, prompt.target === 'add' ? undefined : prompt.target) : []
  const conflictCount = conflicts.size

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] leading-relaxed text-mute">
        Bấm vào ô phím rồi nhấn tổ hợp mới. Phím “Toàn cục” vẫn chạy khi MTMix không được chọn, ví dụ bấm clicker (PageDown/PageUp) khi cửa sổ trình chiếu PowerPoint đang giữ tiêu điểm. Phím toàn cục cần Ctrl/Alt hoặc là phím F, PageUp/PageDown, media, Numpad để không chặn việc gõ chữ ở ứng dụng khác. Thay đổi có hiệu lực sau khi bấm “Lưu cài đặt”.
      </p>

      {/* Thêm phím tắt */}
      <fieldset className="rounded border border-line p-2.5">
        <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-mute">Thêm phím tắt</legend>
        <div className="flex flex-wrap items-start gap-2">
          <RecordButton
            keys={draft.keys}
            label="Ghi tổ hợp phím cho phím tắt mới"
            onRecorded={(k) => {
              if (conflictingBindings(bindings, k).length > 0) setPrompt({ target: 'add', keys: k })
              else setDraft((d) => ({ ...d, keys: k, confirmed: false, global: d.global && isGlobalAllowed(k) }))
            }}
          />
          <div className="min-w-[260px] flex-1">
            <ActionSelect
              label="Chức năng của phím tắt mới"
              value={draft.action}
              onChange={(a) => {
                const def = ACTION_BY_ID[a]
                setDraft((d) => ({ ...d, action: a, inputRef: def.input ? (d.inputRef ?? inputs[0]?.id) : undefined, value: def.value?.def }))
              }}
            />
          </div>
          {draftDef.input && <div className="w-[190px]"><InputSelect inputs={inputs} value={draft.inputRef} label="Input của phím tắt mới" onChange={(id) => setDraft((d) => ({ ...d, inputRef: id }))} /></div>}
          {draftDef.value && <ValueInput spec={draftDef.value} value={draft.value} label={`${draftDef.value.label} của phím tắt mới`} onChange={(v) => setDraft((d) => ({ ...d, value: v }))} />}
          <label className="inline-flex items-center gap-1.5 self-center text-[12px]" title={draft.keys && !isGlobalAllowed(draft.keys) ? 'Phím này không dùng làm phím toàn cục được' : 'Hoạt động cả khi MTMix không được chọn'}>
            <input type="checkbox" checked={draft.global} disabled={!draft.keys || !isGlobalAllowed(draft.keys)} onChange={(e) => setDraft((d) => ({ ...d, global: e.target.checked }))} />
            Toàn cục
          </label>
          <button type="button" className="btn btn-accent" disabled={!!draftProblem} title={draftProblem ?? 'Thêm phím tắt'} onClick={() => void addBinding()}>
            <Plus size={14} aria-hidden /> Thêm
          </button>
        </div>
        {draft.keys && draftProblem && <p className="mt-1.5 text-[11px] text-warn">{draftProblem}</p>}
        {draft.confirmed && draft.keys && <p className="mt-1.5 text-[11px] text-warn">Sẽ ghi đè phím tắt cũ dùng {formatKeys(draft.keys)} khi bấm Thêm.</p>}
      </fieldset>

      {/* Hỏi khi phím vừa ghi đã có chủ */}
      {prompt && (
        <div role="alertdialog" aria-label="Phím đã được gán" className="rounded border border-warn/60 bg-warn/10 p-3">
          <p className="flex items-start gap-2 text-[13px]">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
            <span>
              <Keycaps keys={prompt.keys} /> đang dùng cho:{' '}
              {promptOwners.map((o, i) => (
                <strong key={o.id} className="font-semibold">
                  {i > 0 && '; '}
                  {describeBinding(o, inputName)}
                </strong>
              ))}
              . Ghi đè sẽ chuyển phím này sang chức năng mới và bỏ gán cũ.
            </span>
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <button className="btn" autoFocus onClick={() => resolvePrompt(false)}>
              Huỷ
            </button>
            <button className="btn btn-accent" onClick={() => resolvePrompt(true)}>
              Ghi đè
            </button>
          </div>
        </div>
      )}

      {importPrompt && (
        <div role="alertdialog" aria-label="Phím tắt nhập bị trùng" className="rounded border border-warn/60 bg-warn/10 p-3">
          <p className="flex items-start gap-2 text-[13px]">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
            <span>Tệp có {importPrompt.conflicts.length} phím trùng với phím tắt hiện có. Chọn một cách xử lý cho tất cả:</span>
          </p>
          <ul className="mt-2 max-h-32 list-disc space-y-0.5 overflow-auto pl-8 text-[12px]">
            {importPrompt.conflicts.map((c, i) => (
              <li key={i}>
                <strong>{formatKeys(c.keys)}</strong>: hiện là “{c.existing.map((e) => describeBinding(e, inputName)).join('; ')}”, tệp là “{describeBinding(c.incoming, inputName)}”
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-end gap-2">
            <button className="btn" autoFocus onClick={() => finishImport('cancel')}>
              Huỷ nhập
            </button>
            <button className="btn" onClick={() => finishImport('skip')}>
              Bỏ qua phím trùng (giữ hiện có)
            </button>
            <button className="btn btn-accent" onClick={() => finishImport('overwrite')}>
              Ghi đè bằng tệp
            </button>
          </div>
        </div>
      )}

      {conflictCount > 0 && (
        <p role="status" className="flex items-center gap-2 rounded border border-warn/60 bg-warn/10 px-3 py-2 text-[12px] text-warn">
          <AlertTriangle size={14} aria-hidden /> Có {conflictCount} phím bị gán trùng (đánh dấu vàng bên dưới). Dùng “Giữ dòng này” để giữ một chức năng và bỏ các dòng còn lại.
        </p>
      )}
      {note && (
        <p role="status" className={`text-[12px] ${note.tone === 'ok' ? 'text-preview' : 'text-warn'}`}>
          {note.text}
        </p>
      )}

      {/* Thanh công cụ */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <label htmlFor={searchId} className="sr-only">
            Tìm phím tắt
          </label>
          <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
          <input id={searchId} className="field !pl-7 !py-1" placeholder="Tìm theo phím, chức năng, input…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm('Khôi phục toàn bộ phím tắt về mặc định? Các phím tắt bạn thêm sẽ bị xoá (chỉ áp dụng khi bấm Lưu cài đặt).')) {
              onChange(cloneDefaultBindings())
              setPrompt(null)
              setNote({ tone: 'ok', text: 'Đã khôi phục mặc định (nhớ bấm Lưu cài đặt).' })
            }
          }}
        >
          <RotateCcw size={13} aria-hidden /> Khôi phục mặc định
        </button>
        <button type="button" className="btn" onClick={() => void doExport()}>
          <Download size={13} aria-hidden /> Xuất…
        </button>
        <button type="button" className="btn" onClick={() => void doImport()}>
          <Upload size={13} aria-hidden /> Nhập…
        </button>
      </div>

      {/* Bảng */}
      <div className="max-h-[38vh] overflow-auto rounded border border-line">
        <table className="w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10 bg-panel2 text-left text-[11px] uppercase tracking-wide text-mute">
            <tr>
              <th scope="col" className="w-[150px] px-2 py-1.5 font-medium">Phím</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Chức năng</th>
              <th scope="col" className="w-[260px] px-2 py-1.5 font-medium">Input / Giá trị</th>
              <th scope="col" className="w-[70px] px-2 py-1.5 font-medium">Toàn cục</th>
              <th scope="col" className="w-[44px] px-2 py-1.5 font-medium"><span className="sr-only">Xoá</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-mute">
                  {bindings.length === 0 ? 'Chưa có phím tắt nào. Dùng “Thêm phím tắt” hoặc “Khôi phục mặc định”.' : 'Không có phím tắt khớp từ khoá.'}
                </td>
              </tr>
            )}
            {visible.map((b) => {
              const def = ACTION_BY_ID[b.action]
              const clash = conflicts.get(b.keys)?.filter((x) => x.id !== b.id)
              const issue = b.global ? issueById.get(b.id) : undefined
              const problem = bindingProblem(b)
              return (
                <tr key={b.id} className={`border-t border-line align-top ${clash ? 'bg-warn/10 shadow-[inset_3px_0_0_#F59E0B]' : ''}`}>
                  <td className="px-2 py-1.5">
                    <RecordButton keys={b.keys} label={`Đổi phím của: ${describeBinding(b, inputName)}`} onRecorded={(k) => rerecord(b, k)} className="!min-w-0 !w-full" />
                  </td>
                  <td className="px-2 py-1.5">
                    <ActionSelect label={`Chức năng của phím ${formatKeys(b.keys)}`} value={b.action} onChange={(a) => changeAction(b, a)} />
                    {clash && (
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-warn">
                        <AlertTriangle size={12} aria-hidden />
                        Trùng phím với: {clash.map((c) => describeBinding(c, inputName)).join('; ')}
                        <button type="button" className="btn !min-h-0 !px-1.5 !py-0.5 !text-[11px]" onClick={() => onChange(keepOnly(bindings, b.id))}>
                          Giữ dòng này
                        </button>
                      </p>
                    )}
                    {issue && (
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-program">
                        <AlertTriangle size={12} aria-hidden /> Không đăng ký được toàn cục: {issue.reason}
                      </p>
                    )}
                    {problem && <p className="mt-1 text-[11px] text-program">{problem}</p>}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {def.input && <div className="min-w-[150px] flex-1"><InputSelect inputs={inputs} value={b.inputRef} label={`Input của phím ${formatKeys(b.keys)}`} onChange={(id) => patchRow(b.id, { inputRef: id })} /></div>}
                      {def.value && <ValueInput spec={def.value} value={b.value} label={`${def.value.label} của phím ${formatKeys(b.keys)}`} onChange={(v) => patchRow(b.id, { value: v })} />}
                      {!def.input && !def.value && <span className="text-mute">—</span>}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      aria-label={`Toàn cục cho phím ${formatKeys(b.keys)}`}
                      title={isGlobalAllowed(b.keys) ? 'Hoạt động cả khi MTMix không được chọn' : 'Phím này không dùng làm phím toàn cục được (cần Ctrl/Alt, phím F, PageUp/PageDown, media hoặc Numpad)'}
                      checked={!!b.global}
                      disabled={!isGlobalAllowed(b.keys)}
                      onChange={(e) => void toggleGlobal(b, e.target.checked)}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <button type="button" className="btn btn-danger !min-h-0 !p-1" aria-label={`Xoá phím tắt ${formatKeys(b.keys)}`} title="Xoá" onClick={() => onChange(bindings.filter((x) => x.id !== b.id))}>
                      <Trash2 size={13} aria-hidden />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-mute">
        {bindings.length} phím tắt. Phím hệ thống (Alt+F4, Ctrl+W, phím Windows…) không thể gán. Phím gắn với input cụ thể vẫn đúng khi bạn sắp xếp lại input; nếu input bị xoá sẽ hiện “{UNKNOWN_INPUT}” và không làm gì.
      </p>
    </div>
  )
}

/** Bỏ các trường undefined để JSON/so sánh gọn. */
function stripUndefined(b: Binding): Binding {
  const out: Binding = { id: b.id, keys: b.keys, action: b.action }
  if (b.inputRef !== undefined) out.inputRef = b.inputRef
  if (b.value !== undefined) out.value = b.value
  if (b.global) out.global = true
  return out
}
