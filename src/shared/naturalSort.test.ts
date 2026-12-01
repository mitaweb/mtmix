import { describe, expect, it } from 'vitest'
import { filterImageFiles, isImageFileName, naturalCompare } from './naturalSort'

describe('naturalSort', () => {
  it('sắp xếp số theo giá trị, không theo chữ', () => {
    expect(['img10.png', 'img2.png', 'img1.png'].sort(naturalCompare)).toEqual(['img1.png', 'img2.png', 'img10.png'])
  })
  it('chỉ giữ tệp ảnh, không phân biệt hoa thường', () => {
    expect(filterImageFiles(['b.JPG', 'a.txt', 'a10.webp', 'a2.gif', 'c.bmp', 'd.jpeg', 'e.png', 'f'])).toEqual([
      'a2.gif',
      'a10.webp',
      'b.JPG',
      'c.bmp',
      'd.jpeg',
      'e.png'
    ])
  })
  it('bỏ tệp chỉ có đuôi (.png) và tệp không đuôi', () => {
    expect(isImageFileName('.png')).toBe(false)
    expect(isImageFileName('png')).toBe(false)
  })
})
