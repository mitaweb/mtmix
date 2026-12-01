import { describe, expect, it } from 'vitest'
import { createInitialState, makeInput, productionReducer as reduce, type ProductionState } from './production'
import { parseProject, serializeProject } from './project'
import { tabBadges, visibleInputs } from './tabs'

const withInputs = (...ids: string[]): ProductionState =>
  ids.reduce((s, id) => reduce(s, { type: 'addInput', input: makeInput('color', id) }), createInitialState())

const ids = (s: ProductionState): string[] => s.tabs.map((t) => t.id)

describe('input tabs: create / rename / delete / move', () => {
  it('starts with no tabs and "All" active', () => {
    const s = createInitialState()
    expect(s.tabs).toEqual([])
    expect(s.activeTabId).toBeNull()
  })

  it('creates tabs with a default name and trims given names', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1' })
    s = reduce(s, { type: 'createTab', id: 't2', name: '  Camera  ' })
    expect(s.tabs.map((t) => t.name)).toEqual(['Tab 1', 'Camera'])
    expect(s.tabs[0].inputIds).toEqual([])
  })

  it('ignores a duplicate tab id', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1' })
    s = reduce(s, { type: 'createTab', id: 't1', name: 'Khác' })
    expect(s.tabs).toHaveLength(1)
  })

  it('renames a tab and ignores blank names', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1', name: 'A' })
    s = reduce(s, { type: 'renameTab', id: 't1', name: ' Sân khấu ' })
    expect(s.tabs[0].name).toBe('Sân khấu')
    const same = reduce(s, { type: 'renameTab', id: 't1', name: '   ' })
    expect(same).toBe(s)
  })

  it('deleting a tab keeps the inputs and falls back to "All" when it was active', () => {
    let s = withInputs('a', 'b')
    s = reduce(s, { type: 'createTab', id: 't1' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    s = reduce(s, { type: 'setActiveTab', id: 't1' })
    s = reduce(s, { type: 'deleteTab', id: 't1' })
    expect(s.tabs).toEqual([])
    expect(s.activeTabId).toBeNull()
    expect(s.inputs.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('deleting an inactive tab keeps the active one', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1' })
    s = reduce(s, { type: 'createTab', id: 't2' })
    s = reduce(s, { type: 'setActiveTab', id: 't2' })
    s = reduce(s, { type: 'deleteTab', id: 't1' })
    expect(s.activeTabId).toBe('t2')
  })

  it('moves tabs and clamps the target index', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 'a' })
    s = reduce(s, { type: 'createTab', id: 'b' })
    s = reduce(s, { type: 'createTab', id: 'c' })
    s = reduce(s, { type: 'moveTab', id: 'c', toIndex: 0 })
    expect(ids(s)).toEqual(['c', 'a', 'b'])
    s = reduce(s, { type: 'moveTab', id: 'c', toIndex: 99 })
    expect(ids(s)).toEqual(['a', 'b', 'c'])
  })

  it('setActiveTab rejects unknown tabs; null means "All"', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1' })
    expect(reduce(s, { type: 'setActiveTab', id: 'nope' })).toBe(s)
    s = reduce(s, { type: 'setActiveTab', id: 't1' })
    expect(s.activeTabId).toBe('t1')
    s = reduce(s, { type: 'setActiveTab', id: null })
    expect(s.activeTabId).toBeNull()
  })

  it('cycleTab walks All -> tabs -> All in both directions', () => {
    let s = reduce(createInitialState(), { type: 'createTab', id: 'a' })
    s = reduce(s, { type: 'createTab', id: 'b' })
    const seq: (string | null)[] = []
    for (let i = 0; i < 4; i++) {
      s = reduce(s, { type: 'cycleTab', dir: 1 })
      seq.push(s.activeTabId)
    }
    expect(seq).toEqual(['a', 'b', null, 'a'])
    s = reduce(s, { type: 'cycleTab', dir: -1 })
    expect(s.activeTabId).toBeNull()
    s = reduce(s, { type: 'cycleTab', dir: -1 })
    expect(s.activeTabId).toBe('b')
  })

  it('cycleTab is a no-op without tabs', () => {
    const s = createInitialState()
    expect(reduce(s, { type: 'cycleTab', dir: 1 })).toBe(s)
  })
})

describe('input tabs: assignment', () => {
  const base = (): ProductionState => {
    let s = withInputs('a', 'b', 'c')
    s = reduce(s, { type: 'createTab', id: 't1' })
    return reduce(s, { type: 'createTab', id: 't2' })
  }

  it('an input can belong to several tabs; assigning twice is idempotent', () => {
    let s = base()
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't2', inputId: 'a' })
    const again = reduce(s, { type: 'assignInputToTab', tabId: 't2', inputId: 'a' })
    expect(again).toBe(s)
    expect(s.tabs.map((t) => t.inputIds)).toEqual([['a'], ['a']])
  })

  it('ignores unknown tabs or inputs', () => {
    const s = base()
    expect(reduce(s, { type: 'assignInputToTab', tabId: 'x', inputId: 'a' })).toBe(s)
    expect(reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'zzz' })).toBe(s)
  })

  it('unassigns without deleting the input', () => {
    let s = base()
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    s = reduce(s, { type: 'unassignInputFromTab', tabId: 't1', inputId: 'a' })
    expect(s.tabs[0].inputIds).toEqual([])
    expect(s.inputs).toHaveLength(3)
  })

  it('removing an input removes it from every tab', () => {
    let s = base()
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't2', inputId: 'a' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't2', inputId: 'b' })
    s = reduce(s, { type: 'removeInput', id: 'a' })
    expect(s.tabs.map((t) => t.inputIds)).toEqual([[], ['b']])
  })

  it('visibleInputs: All shows everything; a tab shows only its inputs, with global numbers', () => {
    let s = base()
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'c' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    expect(visibleInputs(s).map((v) => v.input.id)).toEqual(['a', 'b', 'c'])
    s = reduce(s, { type: 'setActiveTab', id: 't1' })
    const v = visibleInputs(s)
    expect(v.map((x) => x.input.id)).toEqual(['a', 'c'])
    expect(v.map((x) => x.number)).toEqual([1, 3])
  })

  it('tabBadges counts inputs and flags program / preview membership', () => {
    let s = base()
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'a' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'b' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't2', inputId: 'c' })
    s = reduce(s, { type: 'setPreview', id: 'b' })
    s = reduce(s, { type: 'cut' }) // program = b, preview = a
    const badges = tabBadges(s)
    expect(badges.all).toEqual({ count: 3, program: true, preview: true })
    expect(badges.byTab.t1).toEqual({ count: 2, program: true, preview: true })
    expect(badges.byTab.t2).toEqual({ count: 1, program: false, preview: false })
  })
})

describe('input tabs: project file', () => {
  it('round-trips tabs', () => {
    let s = withInputs('a', 'b')
    s = reduce(s, { type: 'createTab', id: 't1', name: 'Sân khấu' })
    s = reduce(s, { type: 'assignInputToTab', tabId: 't1', inputId: 'b' })
    const out = parseProject(serializeProject(s, { stream: { url: '', bitrateKbps: 1 } }))
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.project.tabs).toEqual([{ id: 't1', name: 'Sân khấu', inputIds: ['b'] }])
  })

  it('sanitizes garbage: bad entries, duplicate ids, unknown inputs, blank names', () => {
    const raw = JSON.stringify({
      app: 'MTMix',
      version: 1,
      inputs: [{ id: 'c', kind: 'color' }],
      tabs: [
        { id: 't1', name: '  ', inputIds: ['c', 'c', 'ghost', 5] },
        { id: 't1', name: 'Trùng', inputIds: [] },
        { name: 'no id' },
        7,
        { id: 't2', name: 'Ok', inputIds: 'nope' }
      ]
    })
    const out = parseProject(raw)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.project.tabs).toEqual([
      { id: 't1', name: 'Tab 1', inputIds: ['c'] },
      { id: 't2', name: 'Ok', inputIds: [] }
    ])
  })

  it('old files without tabs load with none, and loadProject resets the active tab', () => {
    const out = parseProject(JSON.stringify({ app: 'MTMix', version: 1, inputs: [] }))
    expect(out.ok && out.project.tabs).toEqual([])
    let s = reduce(createInitialState(), { type: 'createTab', id: 't1' })
    s = reduce(s, { type: 'setActiveTab', id: 't1' })
    s = reduce(s, {
      type: 'loadProject',
      inputs: [],
      overlays: [],
      durationMs: 500,
      tbarKind: 'fade',
      tabs: [{ id: 'x', name: 'X', inputIds: [] }]
    })
    expect(s.activeTabId).toBeNull()
    expect(ids(s)).toEqual(['x'])
  })
})
