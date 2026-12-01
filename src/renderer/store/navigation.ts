// Nút Trước / Sau trên ô input: tạo patch cho updateInput theo đúng cách source đọc (thuần).

import type { InputConfig } from '@shared/types'

export const supportsNav = (i: InputConfig): boolean => i.kind === 'powerpoint' || i.kind === 'list' || i.kind === 'photos'

/**
 * Patch điều hướng; null nếu input không hỗ trợ.
 * PowerPoint: đổi `slide` (kẹp theo slideCount nếu đã biết; source cũng tự kẹp).
 * Danh sách / ảnh: tăng cmdToken + đặt cmd.
 */
export function navPatch(input: InputConfig, dir: 1 | -1, slideCount = 0): Partial<InputConfig> | null {
  switch (input.kind) {
    case 'powerpoint': {
      const max = slideCount > 0 ? slideCount - 1 : Number.MAX_SAFE_INTEGER
      const slide = Math.min(max, Math.max(0, input.slide + dir))
      return slide === input.slide ? null : { slide }
    }
    case 'list':
    case 'photos':
      return { cmd: dir > 0 ? 'next' : 'prev', cmdToken: input.cmdToken + 1 } as Partial<InputConfig>
    default:
      return null
  }
}
