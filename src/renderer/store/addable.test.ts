import { describe, expect, it } from 'vitest'
import { defaultTitleTemplate } from '@shared/inputKinds2'
import type { InputKind } from '@shared/types'
import { ADD_SECTIONS } from '../ui/addMenu'
import { DEFAULT_NAMES, makeInput } from './production'

describe('default audio of newly inserted inputs', () => {
  const kinds = Object.keys(DEFAULT_NAMES) as InputKind[]

  it.each(kinds)('%s starts unmuted at 0 dB', (kind) => {
    const input = makeInput(kind, 'x')
    expect(input.audio.muted).toBe(false)
    expect(input.audio.gainDb).toBe(0)
  })

  it.each(['ticker', 'clock', 'countdown', 'scoreboard'] as const)('title template %s starts unmuted at 0 dB', (t) => {
    const input = defaultTitleTemplate(t, 'x', 'n')
    expect(input.audio.muted).toBe(false)
    expect(input.audio.gainDb).toBe(0)
  })

  it('covers every kind the add menu offers', () => {
    for (const s of ADD_SECTIONS) for (const i of s.items) expect(kinds).toContain(i.kind)
  })
})
