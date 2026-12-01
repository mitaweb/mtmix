import type { MtmixApi } from '@shared/types'

declare global {
  interface Window {
    /** Có mặt trong Electron; undefined khi mở renderer trong trình duyệt thường (chế độ xem thử). */
    mtmix?: MtmixApi
  }
}
export {}
