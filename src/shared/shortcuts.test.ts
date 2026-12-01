import { describe, expect, it } from 'vitest'
import {
  ACTIONS,
  ACTION_BY_ID,
  DEFAULT_BINDINGS,
  bindingProblem,
  assignBinding,
  canTriggerLocally,
  conflictingBindings,
  keepOnly,
  mergeImported,
  describeBinding,
  eventToKeys,
  findConflicts,
  formatKeyParts,
  isGlobalAllowed,
  isReservedKeys,
  matchBindings,
  normalizeKeys,
  parseShortcutsFile,
  planGlobalRegistrations,
  sanitizeBindings,
  serializeShortcuts,
  toElectronAccelerator,
  type Binding
} from './shortcuts'

const ev = (code: string, mods: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> = {}, key = '') => ({
  code,
  key,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ...mods
})

describe('eventToKeys', () => {
  it('uses the physical key (code) so it is layout independent', () => {
    expect(eventToKeys(ev('KeyS', { ctrlKey: true }, 's'))).toBe('Ctrl+S')
    expect(eventToKeys(ev('Digit1', {}, '&'))).toBe('1')
    expect(eventToKeys(ev('Space', {}, ' '))).toBe('Space')
  })

  it('orders modifiers Ctrl, Alt, Shift, Meta', () => {
    expect(eventToKeys(ev('F1', { shiftKey: true, ctrlKey: true }))).toBe('Ctrl+Shift+F1')
    expect(eventToKeys(ev('F9', { altKey: true, ctrlKey: true }))).toBe('Ctrl+Alt+F9')
    expect(eventToKeys(ev('KeyA', { metaKey: true, shiftKey: true, altKey: true, ctrlKey: true }))).toBe('Ctrl+Alt+Shift+Meta+A')
  })

  it('keeps numpad keys distinct from the digit row', () => {
    expect(eventToKeys(ev('Numpad3', {}, '3'))).toBe('Numpad3')
    expect(eventToKeys(ev('Digit3', {}, '3'))).toBe('3')
    expect(eventToKeys(ev('NumpadEnter', {}, 'Enter'))).toBe('NumpadEnter')
    expect(eventToKeys(ev('Enter', {}, 'Enter'))).toBe('Enter')
  })

  it('names navigation keys and arrows', () => {
    expect(eventToKeys(ev('PageDown'))).toBe('PageDown')
    expect(eventToKeys(ev('ArrowLeft'))).toBe('Left')
    expect(eventToKeys(ev('Escape'))).toBe('Esc')
    expect(eventToKeys(ev('Tab', { ctrlKey: true }))).toBe('Ctrl+Tab')
  })

  it('returns null for a bare modifier press', () => {
    expect(eventToKeys(ev('ControlLeft', { ctrlKey: true }, 'Control'))).toBeNull()
    expect(eventToKeys(ev('ShiftRight', { shiftKey: true }, 'Shift'))).toBeNull()
    expect(eventToKeys(ev('MetaLeft', { metaKey: true }, 'Meta'))).toBeNull()
  })

  it('falls back to a single printable key when the code is unknown', () => {
    expect(eventToKeys(ev('', {}, 'q'))).toBe('Q')
    expect(eventToKeys(ev('IntlRo', {}, 'Dead'))).toBeNull()
  })
})

describe('normalizeKeys', () => {
  it('canonicalises case, order and spacing', () => {
    expect(normalizeKeys('shift+ctrl+f1')).toBe('Ctrl+Shift+F1')
    expect(normalizeKeys(' ctrl + alt + f9 ')).toBe('Ctrl+Alt+F9')
    expect(normalizeKeys('numpad3')).toBe('Numpad3')
    expect(normalizeKeys('pagedown')).toBe('PageDown')
  })
  it('rejects garbage and modifier-only strings', () => {
    expect(normalizeKeys('')).toBeNull()
    expect(normalizeKeys('Ctrl+')).toBeNull()
    expect(normalizeKeys('Ctrl+Shift')).toBeNull()
    expect(normalizeKeys('Ctrl+Banana')).toBeNull()
    expect(normalizeKeys('F1+F2')).toBeNull()
  })
  it('is idempotent for output of eventToKeys', () => {
    const k = eventToKeys(ev('Numpad7', { ctrlKey: true, altKey: true }))!
    expect(normalizeKeys(k)).toBe(k)
  })
})

describe('formatKeyParts', () => {
  it('gives friendly labels', () => {
    expect(formatKeyParts('Ctrl+Shift+F1')).toEqual(['Ctrl', 'Shift', 'F1'])
    expect(formatKeyParts('Numpad3')).toEqual(['Num 3'])
    expect(formatKeyParts('Left')).toEqual(['←'])
    expect(formatKeyParts('PageDown')).toEqual(['Page Down'])
    expect(formatKeyParts('Ctrl+Alt+Meta+Space')).toEqual(['Ctrl', 'Alt', 'Win', 'Space'])
  })
})

describe('reserved keys', () => {
  it('never allows stealing system / window-closing keys', () => {
    for (const k of ['Alt+F4', 'Ctrl+W', 'Ctrl+Alt+Delete', 'Ctrl+Shift+Esc', 'Alt+Tab', 'Meta+A', 'Ctrl+Meta+F1']) {
      expect(isReservedKeys(k), k).toBe(true)
    }
  })
  it('allows ordinary combos', () => {
    for (const k of ['Space', 'Ctrl+1', 'F1', 'Ctrl+Tab', 'Alt+F6']) expect(isReservedKeys(k), k).toBe(false)
  })
})

describe('isGlobalAllowed', () => {
  it('requires a modifier for ordinary letters and digits', () => {
    expect(isGlobalAllowed('A')).toBe(false)
    expect(isGlobalAllowed('1')).toBe(false)
    expect(isGlobalAllowed('Space')).toBe(false)
    expect(isGlobalAllowed('Shift+A')).toBe(false)
    expect(isGlobalAllowed('Ctrl+Alt+F9')).toBe(true)
    expect(isGlobalAllowed('Ctrl+1')).toBe(true)
    expect(isGlobalAllowed('Alt+B')).toBe(true)
  })
  it('allows F-keys, PageUp/Down, media keys and numpad without modifier', () => {
    for (const k of ['F6', 'F13', 'PageDown', 'PageUp', 'MediaPlayPause', 'MediaTrackNext', 'Numpad3', 'NumpadAdd']) {
      expect(isGlobalAllowed(k), k).toBe(true)
    }
  })
  it('rejects reserved and unregisterable keys', () => {
    expect(isGlobalAllowed('Alt+F4')).toBe(false)
    expect(isGlobalAllowed('NumpadEnter')).toBe(false)
  })
})

describe('toElectronAccelerator', () => {
  it('maps to the Electron accelerator syntax', () => {
    expect(toElectronAccelerator('Ctrl+Alt+F9')).toBe('Ctrl+Alt+F9')
    expect(toElectronAccelerator('Numpad3')).toBe('num3')
    expect(toElectronAccelerator('Ctrl+Enter')).toBe('Ctrl+Return')
    expect(toElectronAccelerator('PageDown')).toBe('PageDown')
    expect(toElectronAccelerator('MediaTrackNext')).toBe('MediaNextTrack')
    expect(toElectronAccelerator('Ctrl+Shift+A')).toBe('Ctrl+Shift+A')
  })
  it('returns null for keys Electron cannot register', () => {
    expect(toElectronAccelerator('NumpadEnter')).toBeNull()
  })
})

describe('defaults', () => {
  const by = (keys: string): Binding[] => DEFAULT_BINDINGS.filter((b) => b.keys === keys)
  it('reproduces the previous hard-coded shortcuts', () => {
    expect(by('Space')[0].action).toBe('cut')
    expect(by('Enter')[0].action).toBe('fade')
    expect(by('Ctrl+S')[0].action).toBe('save')
    expect(by('Ctrl+Shift+S')[0].action).toBe('saveAs')
    expect(by('Ctrl+O')[0].action).toBe('open')
    expect(by('Ctrl+Tab')[0].action).toBe('tabNext')
    expect(by('Ctrl+Shift+Tab')[0].action).toBe('tabPrev')
    expect(by('PageDown')[0].action).toBe('pptNext')
    expect(by('Right')[0].action).toBe('pptNext')
    expect(by('PageUp')[0].action).toBe('pptPrev')
    expect(by('Left')[0].action).toBe('pptPrev')
    expect(by('B')[0].action).toBe('pptBlack')
    for (let n = 1; n <= 9; n++) {
      expect(by(String(n))[0]).toMatchObject({ action: 'previewN', value: n })
      expect(by(`Numpad${n}`)[0]).toMatchObject({ action: 'previewN', value: n })
    }
    for (let c = 1; c <= 4; c++) expect(by(`F${c}`)[0]).toMatchObject({ action: 'overlayToggle', value: c })
  })
  it('has unique ids, valid keys, known actions and no conflicts', () => {
    expect(new Set(DEFAULT_BINDINGS.map((b) => b.id)).size).toBe(DEFAULT_BINDINGS.length)
    for (const b of DEFAULT_BINDINGS) {
      expect(normalizeKeys(b.keys), b.keys).toBe(b.keys)
      expect(ACTION_BY_ID[b.action], b.action).toBeDefined()
    }
    expect(findConflicts(DEFAULT_BINDINGS).size).toBe(0)
  })
})

describe('action catalogue', () => {
  it('has unique ids and Vietnamese labels with a group', () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length)
    for (const a of ACTIONS) {
      expect(a.label.length).toBeGreaterThan(2)
      expect(a.group.length).toBeGreaterThan(2)
    }
  })
  it('covers every requested group and action', () => {
    const groups = new Set(ACTIONS.map((a) => a.group))
    for (const g of ['Chuyển cảnh', 'Preview / Program', 'Overlay', 'Phát media', 'PowerPoint', 'Âm thanh', 'Ghi / Stream / Output', 'Dự án / giao diện']) {
      expect(groups.has(g as never), g).toBe(true)
    }
    for (const id of [
      'cut', 'fade', 'wipe', 'slide', 'zoom', 'transitionDefault', 'tbarZero', 'tbarFull',
      'previewN', 'cutN', 'fadeN', 'previewInput', 'cutInput', 'fadeInput',
      'overlayToggle', 'overlayOn', 'overlayOff', 'overlayInputToggle',
      'mediaPlayProgram', 'mediaPausePreview', 'mediaRestartInput', 'playlistNextProgram', 'playlistPrevInput',
      'pptNext', 'pptPrev', 'pptFirst', 'pptLast', 'pptBlack',
      'masterMuteToggle', 'inputMuteToggle', 'masterVolUp', 'masterVolDown',
      'recordStart', 'recordStop', 'streamStart', 'streamStop', 'outputOpen', 'outputClose',
      'save', 'saveAs', 'open', 'tabNext', 'tabPrev', 'openSettings'
    ]) {
      expect(ACTION_BY_ID[id as never], id).toBeDefined()
    }
  })
  it('has Tua tới / Tua lùi N giây for Program, Preview and a specific input, with no default key', () => {
    for (const t of ['Program', 'Preview', 'Input']) {
      for (const d of ['Forward', 'Back']) {
        const def = ACTION_BY_ID[`media${d}${t}` as never] as { group: string; value?: { def: number; min: number }; input?: boolean; label: string }
        expect(def, `media${d}${t}`).toBeDefined()
        expect(def.group).toBe('Phát media')
        expect(def.value).toMatchObject({ def: 10, min: 1 })
        expect(!!def.input).toBe(t === 'Input')
      }
    }
    expect(ACTION_BY_ID.mediaForwardProgram.label).toMatch(/Tua tới/)
    expect(ACTION_BY_ID.mediaBackPreview.label).toMatch(/Tua lùi/)
    expect(DEFAULT_BINDINGS.some((b) => /^media(Forward|Back)/.test(b.action))).toBe(false)
  })
  it('marks per-input actions as needing an input', () => {
    expect(ACTION_BY_ID.fadeInput.input).toBe(true)
    expect(ACTION_BY_ID.mediaPlayInput.input).toBe(true)
    expect(ACTION_BY_ID.previewN.input).toBeFalsy()
    expect(ACTION_BY_ID.previewN.value).toMatchObject({ min: 1, def: 1 })
    expect(ACTION_BY_ID.overlayInputToggle.input).toBe(true)
    expect(ACTION_BY_ID.overlayInputToggle.value).toBeDefined()
  })
})

describe('conflicts', () => {
  const b = (id: string, keys: string, action: Binding['action'] = 'cut'): Binding => ({ id, keys, action })
  it('groups bindings that share the same keys', () => {
    const c = findConflicts([b('1', 'Ctrl+1'), b('2', 'Ctrl+1', 'fade'), b('3', 'Ctrl+2')])
    expect([...c.keys()]).toEqual(['Ctrl+1'])
    expect(c.get('Ctrl+1')!.map((x) => x.id)).toEqual(['1', '2'])
  })
  it('returns nothing when keys are unique', () => {
    expect(findConflicts([b('1', 'A'), b('2', 'B')]).size).toBe(0)
  })
})

describe('matchBindings', () => {
  it('returns every binding with the exact same keys', () => {
    const list: Binding[] = [{ id: 'a', keys: 'Ctrl+1', action: 'cut' }, { id: 'b', keys: '1', action: 'previewN', value: 1 }]
    expect(matchBindings(list, 'Ctrl+1').map((x) => x.id)).toEqual(['a'])
    expect(matchBindings(list, '1').map((x) => x.id)).toEqual(['b'])
    expect(matchBindings(list, '2')).toEqual([])
  })
})

describe('canTriggerLocally', () => {
  const bind = (keys: string, action: Binding['action'] = 'cut'): Binding => ({ id: 'x', keys, action })
  it('fires normally on the page', () => {
    expect(canTriggerLocally(bind('Space'), { typing: false, modalOpen: false })).toBe(true)
  })
  it('ignores plain keys while typing, but lets Esc and Ctrl/Alt combos through', () => {
    expect(canTriggerLocally(bind('Space'), { typing: true, modalOpen: false })).toBe(false)
    expect(canTriggerLocally(bind('1', 'previewN'), { typing: true, modalOpen: false })).toBe(false)
    expect(canTriggerLocally(bind('F1', 'overlayToggle'), { typing: true, modalOpen: false })).toBe(false)
    expect(canTriggerLocally(bind('Esc'), { typing: true, modalOpen: false })).toBe(true)
    expect(canTriggerLocally(bind('Ctrl+S', 'save'), { typing: true, modalOpen: false })).toBe(true)
    expect(canTriggerLocally(bind('Alt+1', 'previewN'), { typing: true, modalOpen: false })).toBe(true)
  })
  it('never steals text-editing combos while typing', () => {
    for (const k of ['Ctrl+A', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+Backspace', 'Ctrl+Shift+Left']) {
      expect(canTriggerLocally(bind(k), { typing: true, modalOpen: false }), k).toBe(false)
    }
    expect(canTriggerLocally(bind('Ctrl+A'), { typing: false, modalOpen: false })).toBe(true)
  })
  it('with a dialog open only Ctrl/Alt save/open actions fire', () => {
    expect(canTriggerLocally(bind('Space'), { typing: false, modalOpen: true })).toBe(false)
    expect(canTriggerLocally(bind('Ctrl+Tab', 'tabNext'), { typing: false, modalOpen: true })).toBe(false)
    expect(canTriggerLocally(bind('Ctrl+S', 'save'), { typing: false, modalOpen: true })).toBe(true)
    expect(canTriggerLocally(bind('Ctrl+Shift+S', 'saveAs'), { typing: true, modalOpen: true })).toBe(true)
    expect(canTriggerLocally(bind('Ctrl+O', 'open'), { typing: false, modalOpen: true })).toBe(true)
    expect(canTriggerLocally(bind('S', 'save'), { typing: false, modalOpen: true })).toBe(false)
  })
})

describe('bindingProblem', () => {
  it('flags missing input or out-of-range values', () => {
    expect(bindingProblem({ id: '1', keys: 'A', action: 'fadeInput' })).toMatch(/input/i)
    expect(bindingProblem({ id: '1', keys: 'A', action: 'fadeInput', inputRef: 'x' })).toBeNull()
    expect(bindingProblem({ id: '1', keys: 'A', action: 'previewN', value: 0 })).not.toBeNull()
    expect(bindingProblem({ id: '1', keys: 'A', action: 'previewN', value: 3 })).toBeNull()
    expect(bindingProblem({ id: '1', keys: 'A', action: 'cut' })).toBeNull()
  })
  it('rejects reserved keys and bad global flags', () => {
    expect(bindingProblem({ id: '1', keys: 'Alt+F4', action: 'cut' })).not.toBeNull()
    expect(bindingProblem({ id: '1', keys: 'A', action: 'cut', global: true })).not.toBeNull()
    expect(bindingProblem({ id: '1', keys: 'Ctrl+Alt+F9', action: 'cut', global: true })).toBeNull()
  })
})

describe('sanitizeBindings (migration / import)', () => {
  it('returns null (=> use defaults) when the value is not an array', () => {
    expect(sanitizeBindings(undefined)).toBeNull()
    expect(sanitizeBindings('x')).toBeNull()
    expect(sanitizeBindings({})).toBeNull()
  })
  it('keeps an explicit empty list', () => {
    expect(sanitizeBindings([])).toEqual([])
  })
  it('drops invalid entries, normalises keys, clamps values and fixes ids', () => {
    const out = sanitizeBindings([
      { id: 'a', keys: 'ctrl+shift+f1', action: 'fade' },
      { id: 'a', keys: 'Ctrl+2', action: 'previewN', value: 99 },
      { id: 'c', keys: 'Ctrl+3', action: 'noSuchAction' },
      { id: 'd', keys: 'Ctrl+Banana', action: 'cut' },
      { id: 'e', keys: 'Ctrl+4', action: 'cutInput', inputRef: 5 },
      { id: 'f', keys: 'A', action: 'cut', global: true },
      { id: 'g', keys: 'Ctrl+Alt+F9', action: 'cut', global: true },
      null,
      42
    ])!
    expect(out.map((b) => b.keys)).toEqual(['Ctrl+Shift+F1', 'Ctrl+2', 'A', 'Ctrl+Alt+F9'])
    expect(new Set(out.map((b) => b.id)).size).toBe(out.length)
    expect(out[1].value).toBe(ACTION_BY_ID.previewN.value!.max)
    expect(out[2].global).toBeFalsy()
    expect(out[3].global).toBe(true)
  })
  it('drops per-input bindings that have no input reference', () => {
    expect(sanitizeBindings([{ id: 'a', keys: 'Ctrl+1', action: 'fadeInput' }])).toEqual([])
  })
})

describe('export / import file', () => {
  it('round-trips', () => {
    const text = serializeShortcuts(DEFAULT_BINDINGS)
    const r = parseShortcutsFile(text)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.bindings).toEqual(DEFAULT_BINDINGS)
  })
  it('accepts a bare array too', () => {
    const r = parseShortcutsFile(JSON.stringify([{ id: 'a', keys: 'F6', action: 'cut' }]))
    expect(r).toEqual({ ok: true, bindings: [{ id: 'a', keys: 'F6', action: 'cut' }] })
  })
  it('reports readable errors', () => {
    expect(parseShortcutsFile('not json').ok).toBe(false)
    expect(parseShortcutsFile('{"hello":1}').ok).toBe(false)
  })
})

describe('describeBinding', () => {
  it('names the action and the input', () => {
    const b: Binding = { id: '1', keys: 'Ctrl+1', action: 'fadeInput', inputRef: 'in1' }
    expect(describeBinding(b, (id) => (id === 'in1' ? 'Cam 1' : undefined))).toBe('Fade input “Cam 1” lên Program')
    expect(describeBinding(b, () => undefined)).toContain('(input đã xoá)')
    expect(describeBinding({ id: '2', keys: '3', action: 'previewN', value: 3 }, () => undefined)).toContain('3')
  })
})

describe('conflict resolution (pure)', () => {
  const b = (id: string, keys: string, action: Binding['action'] = 'cut'): Binding => ({ id, keys, action })
  const base = [b('1', 'Ctrl+1', 'fade'), b('2', 'Ctrl+2', 'wipe')]

  it('conflictingBindings finds current owners of a key, ignoring the edited row', () => {
    expect(conflictingBindings(base, 'Ctrl+1').map((x) => x.id)).toEqual(['1'])
    expect(conflictingBindings(base, 'Ctrl+1', '1')).toEqual([])
    expect(conflictingBindings(base, 'Ctrl+9')).toEqual([])
  })

  it('assignBinding adds without conflict', () => {
    const r = assignBinding(base, b('3', 'Ctrl+3'), 'cancel')
    expect(r.applied).toBe(true)
    expect(r.removed).toEqual([])
    expect(r.bindings.map((x) => x.id)).toEqual(['1', '2', '3'])
  })

  it('overwrite removes the old owner so the key does the new action', () => {
    const r = assignBinding(base, b('3', 'Ctrl+1', 'zoom'), 'overwrite')
    expect(r.applied).toBe(true)
    expect(r.removed.map((x) => x.id)).toEqual(['1'])
    expect(r.bindings.map((x) => [x.id, x.keys, x.action])).toEqual([['2', 'Ctrl+2', 'wipe'], ['3', 'Ctrl+1', 'zoom']])
  })

  it('cancel keeps the old binding and discards the new one', () => {
    const r = assignBinding(base, b('3', 'Ctrl+1', 'zoom'), 'cancel')
    expect(r.applied).toBe(false)
    expect(r.bindings).toBe(base)
  })

  it('re-assigning an existing row replaces it in place and is not a conflict with itself', () => {
    const r = assignBinding(base, b('1', 'Ctrl+1', 'zoom'), 'cancel')
    expect(r.applied).toBe(true)
    expect(r.bindings.map((x) => [x.id, x.action])).toEqual([['1', 'zoom'], ['2', 'wipe']])
  })

  it('never creates duplicates', () => {
    const r = assignBinding(base, b('3', 'Ctrl+2'), 'overwrite')
    expect(findConflicts(r.bindings).size).toBe(0)
  })

  it('keepOnly fixes a pre-existing duplicate with one click', () => {
    const dup = [b('1', 'A'), b('2', 'A', 'fade'), b('3', 'A', 'wipe'), b('4', 'B')]
    expect(keepOnly(dup, '2').map((x) => x.id)).toEqual(['2', '4'])
  })

  it('mergeImported overwrite: imported wins, conflicts are reported', () => {
    const r = mergeImported(base, [b('x', 'Ctrl+1', 'zoom'), b('y', 'Ctrl+5')], 'overwrite')
    expect(r.conflicts).toEqual([{ keys: 'Ctrl+1', existing: [base[0]], incoming: b('x', 'Ctrl+1', 'zoom') }])
    expect(r.applied).toBe(2)
    expect(r.skipped).toBe(0)
    expect(r.bindings.map((x) => x.id)).toEqual(['2', 'x', 'y'])
    expect(findConflicts(r.bindings).size).toBe(0)
  })

  it('mergeImported skip: existing wins', () => {
    const r = mergeImported(base, [b('x', 'Ctrl+1', 'zoom'), b('y', 'Ctrl+5')], 'skip')
    expect(r.conflicts).toHaveLength(1)
    expect(r.applied).toBe(1)
    expect(r.skipped).toBe(1)
    expect(r.bindings.map((x) => x.id)).toEqual(['1', '2', 'y'])
  })

  it('mergeImported handles duplicates inside the imported file', () => {
    const r = mergeImported([], [b('x', 'A'), b('y', 'A', 'fade')], 'skip')
    expect(r.bindings.map((x) => x.id)).toEqual(['x'])
    expect(r.conflicts).toHaveLength(1)
  })

  it('mergeImported gives imported ids that clash with existing ids a fresh id', () => {
    const r = mergeImported(base, [b('1', 'Ctrl+7')], 'overwrite')
    expect(new Set(r.bindings.map((x) => x.id)).size).toBe(r.bindings.length)
    expect(r.bindings.some((x) => x.keys === 'Ctrl+7')).toBe(true)
  })
})

describe('planGlobalRegistrations', () => {
  it('registers only global bindings, once per accelerator', () => {
    const p = planGlobalRegistrations([
      { id: 'a', keys: 'Ctrl+Alt+F9', action: 'cut', global: true },
      { id: 'b', keys: 'Ctrl+Alt+F9', action: 'fade', global: true },
      { id: 'c', keys: 'Space', action: 'cut' },
      { id: 'd', keys: 'Numpad1', action: 'pptNext', global: true }
    ])
    expect(p.entries).toEqual([
      { accelerator: 'Ctrl+Alt+F9', keys: 'Ctrl+Alt+F9', ids: ['a', 'b'] },
      { accelerator: 'num1', keys: 'Numpad1', ids: ['d'] }
    ])
    expect(p.invalid).toEqual([])
  })
  it('reports global flags on keys that cannot be global', () => {
    const p = planGlobalRegistrations([{ id: 'x', keys: 'A', action: 'cut', global: true }])
    expect(p.entries).toEqual([])
    expect(p.invalid.map((i) => i.id)).toEqual(['x'])
  })
})
