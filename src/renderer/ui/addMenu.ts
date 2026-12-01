// Menu "Thêm input": các mục + nhóm (thuần; InputStrip chỉ việc vẽ).

import {
  Camera,
  Clock,
  Copy,
  FileImage,
  Image as ImageIcon,
  Images,
  ListVideo,
  Mic,
  Monitor,
  Music,
  Newspaper,
  Palette,
  Radio,
  Timer,
  Trophy,
  Tv,
  Type,
  Video,
  type LucideIcon
} from 'lucide-react'
import type { TitleTemplateKind } from '@shared/inputKinds2'
import { REMOTE_KIND_META } from './editors/remote/remoteKinds'
import type { InputConfig, InputKind } from '@shared/types'

export interface AddItem {
  /** Khoá duy nhất của mục menu. */
  key: string
  kind: InputKind
  /** Chỉ với kind 'titleTemplate'. */
  template?: TitleTemplateKind
  label: string
  Icon: LucideIcon
}
export interface AddSection {
  title: string
  items: AddItem[]
}

const item = (kind: InputKind, label: string, Icon: LucideIcon, template?: TitleTemplateKind): AddItem => ({
  key: template ? `titleTemplate:${template}` : kind,
  kind,
  template,
  label,
  Icon
})

export const ADD_SECTIONS: AddSection[] = [
  {
    title: 'Video & ảnh',
    items: [
      item('video', 'Video', Video),
      item('list', 'Danh sách phát', ListVideo),
      item('image', 'Hình ảnh', ImageIcon),
      item('photos', 'Ảnh trình chiếu', Images),
      item('animatedImage', 'GIF / ảnh động', FileImage),
      item('powerpoint', REMOTE_KIND_META.powerpoint.label, REMOTE_KIND_META.powerpoint.Icon)
    ]
  },
  {
    title: 'Âm thanh',
    items: [item('audioFile', 'Tệp âm thanh', Music), item('audioDevice', 'Thiết bị âm thanh', Mic)]
  },
  {
    title: 'Trực tiếp',
    items: [
      item('camera', 'Camera', Camera),
      item('screen', 'Màn hình', Monitor),
      item('stream', REMOTE_KIND_META.stream.label, REMOTE_KIND_META.stream.Icon),
      item('browser', REMOTE_KIND_META.browser.label, REMOTE_KIND_META.browser.Icon)
    ]
  },
  {
    title: 'Tiêu đề',
    items: [
      item('title', 'Tiêu đề', Type),
      item('titleTemplate', 'Chữ chạy', Newspaper, 'ticker'),
      item('titleTemplate', 'Đồng hồ', Clock, 'clock'),
      item('titleTemplate', 'Đếm ngược', Timer, 'countdown'),
      item('titleTemplate', 'Bảng tỉ số', Trophy, 'scoreboard')
    ]
  },
  {
    title: 'Khác',
    items: [item('color', 'Màu nền', Palette), item('colorBars', 'Sọc màu', Tv), item('virtual', 'Input ảo', Copy)]
  }
]

const ALL_ITEMS: AddItem[] = ADD_SECTIONS.flatMap((s) => s.items)

/** Nhãn + icon cho ô input (xét cả mẫu tiêu đề). */
export function metaFor(input: Pick<InputConfig, 'kind'> & { template?: string }): { label: string; Icon: LucideIcon } {
  const found =
    ALL_ITEMS.find((i) => i.kind === input.kind && (input.kind !== 'titleTemplate' || i.template === input.template)) ??
    ALL_ITEMS.find((i) => i.kind === input.kind)
  return found ?? { label: String(input.kind), Icon: Radio }
}
