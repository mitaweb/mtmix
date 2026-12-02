import type { DisplayInfo } from '@shared/types'
import { api } from '../../bridge'
import { useStore } from '../../store/useStore'
import { autoOutputMessage, decideAutoOutput, type AutoOutputAction } from './autoOutput'
import { closeProgramOutput, currentOutputDisplayId, openProgramOutputOn, programOutput } from './programWindow'

/**
 * Nối sự kiện màn hình (main, đã debounce) với Program output: cắm màn 2 => tự mở; rút => đóng; đổi độ phân giải => mở lại
 * cho vừa. Cờ "người dùng đã đóng" giữ ý người vận hành: không tự mở lại cho tới khi rút / cắm lại màn hoặc mở lại app.
 * Gọi sau khi engine đã chạy; trả về hàm dọn.
 */
export function startAutoOutput(): () => void {
  let disposed = false
  let prev: DisplayInfo[] | null = null
  let userClosed = false
  let programmatic = false
  let chain: Promise<void> = Promise.resolve()

  let on = useStore.getState().settings.autoOutputSecondary

  async function apply(action: AutoOutputAction, next: DisplayInfo[]): Promise<void> {
    if (action.kind === 'none') return
    programmatic = true
    try {
      if (action.kind === 'close') {
        closeProgramOutput()
      } else if (!(await openProgramOutputOn(action.displayId))) {
        return useStore.getState().showToast('Không tự mở được Output ra màn hình 2. Hãy bấm nút Output.')
      }
    } finally {
      programmatic = false
    }
    const msg = autoOutputMessage(action, action.kind === 'close' ? undefined : next.find((d) => d.id === action.displayId))
    if (msg) useStore.getState().showToast(msg)
  }

  async function evaluate(next: DisplayInfo[]): Promise<void> {
    if (disposed) return
    const decision = decideAutoOutput({
      enabled: on,
      prev,
      next,
      isOpen: programOutput.isOpen,
      openDisplayId: currentOutputDisplayId(),
      userClosed
    })
    userClosed = decision.userClosed
    prev = next
    await apply(decision.action, next)
  }

  const enqueue = (next?: DisplayInfo[]): void => {
    chain = chain
      .then(async () => evaluate(next ?? (await api.listDisplays())))
      .catch(() => undefined)
  }

  // Đóng không do logic tự động (Esc, "Đóng output", phím tắt) khi màn 2 còn cắm => tôn trọng, không mở lại.
  const offClosed = programOutput.onClosed(() => {
    if (!programmatic && prev?.some((d) => !d.primary)) userClosed = true
  })
  const offDisplays = api.onDisplaysChanged((list) => enqueue(list))
  // Đổi cài đặt lúc đang chạy: bật lại => xét ngay (và xoá ý "đã đóng" cũ).
  const offStore = useStore.subscribe((st) => {
    const now = st.settings.autoOutputSecondary
    if (now === on) return
    on = now
    if (now) {
      userClosed = false
      enqueue()
    }
  })
  // Khởi động: đọc cài đặt từ đĩa (store có thể chưa nạp xong) rồi xét danh sách màn hình hiện tại.
  void api
    .getSettings()
    .then((s) => {
      if (disposed) return
      on = s.autoOutputSecondary
      enqueue()
    })
    .catch(() => undefined)

  return () => {
    disposed = true
    offClosed()
    offDisplays()
    offStore()
  }
}
