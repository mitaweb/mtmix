import { Globe, Presentation, Radio, type LucideIcon } from 'lucide-react'
import type { RemoteInputKind } from '@shared/remoteInputs'

/** Nhãn + icon cho menu "Thêm input" và thẻ input (gộp vào KIND_META / ADD_ORDER của InputStrip). */
export const REMOTE_KIND_META: Record<RemoteInputKind, { label: string; Icon: LucideIcon }> = {
  stream: { label: 'Luồng mạng', Icon: Radio },
  browser: { label: 'Trình duyệt web', Icon: Globe },
  powerpoint: { label: 'PowerPoint', Icon: Presentation }
}

export const REMOTE_ADD_ORDER: RemoteInputKind[] = ['stream', 'browser', 'powerpoint']
