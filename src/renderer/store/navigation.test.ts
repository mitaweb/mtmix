import { describe, expect, it } from 'vitest'
import { makeInput } from './production'
import { navPatch, supportsNav } from './navigation'

describe('navPatch', () => {
  it('powerpoint: đổi slide và kẹp theo số slide', () => {
    const p = makeInput('powerpoint', 'p', { slide: 2 })
    expect(navPatch(p, 1, 10)).toEqual({ slide: 3 })
    expect(navPatch(p, -1, 10)).toEqual({ slide: 1 })
    expect(navPatch(p, 1, 3)).toBeNull()
    expect(navPatch(makeInput('powerpoint', 'q', { slide: 0 }), -1, 3)).toBeNull()
    expect(navPatch(p, 1)).toEqual({ slide: 3 }) // chưa biết số slide
  })
  it('list / photos: tăng cmdToken', () => {
    const l = makeInput('list', 'l', { cmdToken: 4 })
    expect(navPatch(l, 1)).toEqual({ cmd: 'next', cmdToken: 5 })
    expect(navPatch(l, -1)).toEqual({ cmd: 'prev', cmdToken: 5 })
    expect(navPatch(makeInput('photos', 'f'), -1)).toEqual({ cmd: 'prev', cmdToken: 1 })
  })
  it('loại khác không hỗ trợ', () => {
    const c = makeInput('color', 'c')
    expect(supportsNav(c)).toBe(false)
    expect(navPatch(c, 1)).toBeNull()
    expect(supportsNav(makeInput('list', 'l'))).toBe(true)
  })
})
