import { useEffect } from 'react'
import { canTriggerLocally, eventToKeys, formatKeys, isReservedKeys, matchBindings, type ActionId } from '@shared/shortcuts'
import type { GlobalShortcutIssue } from '@shared/types'
import { api } from '../bridge'
import { startOutputFromSettings, stopOutput } from '../engine/capture/outputs'
import { seekBy } from '../engine/timelineControl'
import { closeProgramOutput, openProgramOutputDefault } from '../engine/output/programWindow'
import { getPptLiveState, pptLiveSend, setPptSlidePersist } from '../engine/sources/remote/pptLiveBus'
import { runBinding, type ShortcutDeps } from '../shortcuts/dispatch'
import { nowMs, useStore } from '../store/useStore'

function isTextTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
}

/** Phím mà giữ lâu thì lặp lại có ý nghĩa (chỉnh âm lượng); còn lại bỏ qua key-repeat. */
const REPEATABLE: ReadonlySet<ActionId> = new Set<ActionId>(['masterVolUp', 'masterVolDown'])

/** Cầu nối thật giữa bộ điều phối thuần và store / engine / API. */
const deps: ShortcutDeps = {
  state: () => {
    const s = useStore.getState()
    return { production: s.production, audio: s.audio, outputs: s.outputs }
  },
  dispatch: (a) => useStore.getState().dispatch(a),
  dispatchAudio: (a) => useStore.getState().dispatchAudio(a),
  now: nowMs,
  seekBy,
  ppt: { stateOf: getPptLiveState, send: pptLiveSend },
  project: {
    save: (as) => void useStore.getState().saveProject(as),
    open: () => void useStore.getState().openProject(),
    openSettings: () => useStore.getState().setSettingsOpen(true)
  },
  output: {
    start: (k) => void startOutputFromSettings(k),
    stop: (k) => void stopOutput(k),
    openWindow: () => void openProgramOutputDefault(),
    closeWindow: closeProgramOutput
  }
}

function announceIssues(failed: GlobalShortcutIssue[], toast: boolean): void {
  const st = useStore.getState()
  st.setShortcutIssues(failed)
  if (toast && failed.length > 0) {
    const list = [...new Set(failed.map((f) => formatKeys(f.keys)))].join(', ')
    st.showToast(`Không đăng ký được phím toàn cục: ${list} (đang được ứng dụng khác dùng hoặc không hợp lệ). Xem Cài đặt → Phím tắt.`)
  }
}

/** Phím tắt: cục bộ (keydown) và toàn cục (main -> IPC) cùng chạy qua `runBinding`. Cấu hình ở Cài đặt → Phím tắt. */
export function useShortcuts(): void {
  // Nhớ slide PowerPoint trực tiếp gần nhất vào dự án (không tự chiếu khi mở lại).
  useEffect(() => {
    setPptSlidePersist((id, slide) => useStore.getState().dispatch({ type: 'updateInput', id, patch: { slide } }))
    return () => setPptSlidePersist(null)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const keys = eventToKeys(e)
      if (!keys || isReservedKeys(keys)) return
      const st = useStore.getState()
      const matches = matchBindings(st.settings.shortcuts, keys)
      if (matches.length === 0) return

      // Nút đang focus bằng bàn phím thì Space/Enter dành cho nút đó.
      if (keys === 'Space' || keys === 'Enter' || keys === 'NumpadEnter') {
        const t = e.target
        if (t instanceof HTMLElement && t !== document.body && t.matches(':focus-visible')) return
      }

      const ctx = { typing: isTextTarget(e.target), modalOpen: st.editingId !== null || st.settingsOpen }
      let handled = false
      for (const b of matches) {
        if (!canTriggerLocally(b, ctx)) continue
        if (e.repeat && !REPEATABLE.has(b.action)) {
          handled = true
          continue
        }
        if (runBinding(b, deps)) handled = true
      }
      if (handled) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Phím toàn cục: main báo id binding vừa bấm.
  useEffect(() => {
    const offTrigger = api.shortcuts.onGlobalTrigger((id) => {
      const b = useStore.getState().settings.shortcuts.find((x) => x.id === id)
      if (b) runBinding(b, deps)
    })
    const offStatus = api.shortcuts.onGlobalStatus((s) => announceIssues(s.failed, true))
    void api.shortcuts.getGlobalStatus().then((s) => announceIssues(s.failed, true))
    return () => {
      offTrigger()
      offStatus()
    }
  }, [])
}
