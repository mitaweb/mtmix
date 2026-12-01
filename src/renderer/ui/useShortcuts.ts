import { useEffect } from 'react'
import { pickPptTarget, planKeyAction, routePptKey } from '@shared/pptLive'
import { getPptLiveState, pptLiveSend, setPptSlidePersist } from '../engine/sources/remote/pptLiveBus'
import { nowMs, useStore } from '../store/useStore'

function isTextTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
}

/** Phím tắt toàn cục (xem SPEC mục 9). */
export function useShortcuts(): void {
  // Nhớ slide PowerPoint trực tiếp gần nhất vào dự án (không tự chiếu khi mở lại).
  useEffect(() => {
    setPptSlidePersist((id, slide) => useStore.getState().dispatch({ type: 'updateInput', id, patch: { slide } }))
    return () => setPptSlidePersist(null)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const st = useStore.getState()
      const mod = e.ctrlKey || e.metaKey

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void st.saveProject(e.shiftKey)
        return
      }
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void st.openProject()
        return
      }
      if (e.ctrlKey && !e.altKey && e.key === 'Tab') {
        if (st.editingId || st.settingsOpen) return
        e.preventDefault()
        st.dispatch({ type: 'cycleTab', dir: e.shiftKey ? -1 : 1 })
        return
      }
      if (mod || e.altKey) return
      if (st.editingId || st.settingsOpen) return
      if (isTextTarget(e.target)) return

      const { inputs } = st.production

      // Phím như clicker: PageDown/PageUp (clicker không dây), mũi tên, B = màn đen. Đích: Program đang chiếu, rồi Preview.
      const pptAction = routePptKey(e)
      if (pptAction) {
        const target = pickPptTarget(inputs, st.production.programId, st.production.previewId, getPptLiveState)
        if (target) {
          e.preventDefault()
          if (!e.repeat) pptLiveSend(target, planKeyAction(pptAction, getPptLiveState(target)))
          return
        }
      }

      if (/^[1-9]$/.test(e.key)) {
        const input = inputs[Number(e.key) - 1]
        if (input) {
          e.preventDefault()
          st.dispatch({ type: 'setPreview', id: input.id })
        }
        return
      }
      if (/^F[1-4]$/.test(e.key)) {
        e.preventDefault()
        st.dispatch({ type: 'toggleOverlay', channel: Number(e.key[1]) - 1 })
        return
      }
      if (e.key === ' ' || e.key === 'Enter') {
        // Nút đang focus bằng bàn phím thì Space/Enter dành cho nút đó.
        const t = e.target
        if (t instanceof HTMLElement && t !== document.body && t.matches(':focus-visible')) return
        e.preventDefault()
        if (e.repeat) return
        if (e.key === ' ') st.dispatch({ type: 'cut' })
        else st.dispatch({ type: 'startTransition', kind: 'fade', now: nowMs() })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
