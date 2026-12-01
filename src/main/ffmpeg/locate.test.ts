import { describe, expect, it } from 'vitest'
import { FFMPEG_NOT_FOUND_MESSAGE, locateFfmpeg } from './locate'

const BUNDLED = 'C:\\Apps\\MTMix\\resources\\ffmpeg\\ffmpeg.exe'
const deps = (existing: string[], onPath: string[] = []) => ({
  exists: (p: string) => existing.includes(p),
  where: async () => onPath,
  bundled: BUNDLED
})

describe('locateFfmpeg', () => {
  it('ưu tiên đường dẫn người dùng đặt nếu file tồn tại', async () => {
    expect(await locateFfmpeg('D:\\ff\\ffmpeg.exe', deps(['D:\\ff\\ffmpeg.exe', BUNDLED]))).toBe('D:\\ff\\ffmpeg.exe')
  })

  it('dùng ffmpeg đi kèm khi không đặt đường dẫn', async () => {
    expect(await locateFfmpeg('', deps([BUNDLED], ['C:\\path\\ffmpeg.exe']))).toBe(BUNDLED)
  })

  it('đường dẫn người dùng sai thì rơi về ffmpeg đi kèm thay vì báo lỗi', async () => {
    expect(await locateFfmpeg('C:\\ffmpeg\\bin\\ffmpeg.exe', deps([BUNDLED]))).toBe(BUNDLED)
  })

  it('không có bản đi kèm thì tìm trên PATH', async () => {
    expect(await locateFfmpeg(undefined, deps([], ['C:\\path\\ffmpeg.exe']))).toBe('C:\\path\\ffmpeg.exe')
  })

  it('không có ở đâu cả thì báo lỗi tiếng Việt', async () => {
    await expect(locateFfmpeg(undefined, deps([]))).rejects.toThrow(FFMPEG_NOT_FOUND_MESSAGE)
  })
})
