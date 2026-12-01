import { useEffect } from 'react'
import { api } from '../bridge'
import { previewCanvas, programCanvas, startEngine, stopEngine } from '../engine/engine'
import { useStore } from '../store/useStore'
import { AudioPanel } from './AudioPanel'
import { BottomBar } from './BottomBar'
import { InputEditor } from './InputEditor'
import { InputStrip } from './InputStrip'
import { Monitor } from './Monitor'
import { SettingsDialog } from './SettingsDialog'
import { StatusBar } from './StatusBar'
import { TopBar } from './TopBar'
import { TransitionColumn } from './TransitionColumn'
import { useShortcuts } from './useShortcuts'
import { useUpdater } from '../store/updater'

export function App() {
  const programName = useStore((s) => s.production.inputs.find((i) => i.id === s.production.programId)?.name ?? 'Trống')
  const previewName = useStore((s) => s.production.inputs.find((i) => i.id === s.production.previewId)?.name ?? 'Trống')
  const loadSettings = useStore((s) => s.loadSettings)

  useShortcuts()

  useEffect(() => useUpdater.getState().init(), [])

  useEffect(() => {
    startEngine()
    void loadSettings()
    return stopEngine
  }, [loadSettings])

  // Main hỏi Lưu / Không lưu / Huỷ khi đóng cửa sổ; renderer chỉ báo trạng thái "chưa lưu" và lưu khi được yêu cầu.
  useEffect(() => {
    api.setDirty(useStore.getState().dirty)
    const unsubDirty = useStore.subscribe((s, prev) => {
      if (s.dirty !== prev.dirty) api.setDirty(s.dirty)
    })
    const unsubClose = api.onSaveThenClose(() => {
      void (async () => {
        await useStore.getState().saveProject()
        // Người dùng huỷ hộp thoại lưu thì giữ cửa sổ mở.
        if (!useStore.getState().dirty) api.closeNow()
      })()
    })
    return () => {
      unsubDirty()
      unsubClose()
    }
  }, [])

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <TopBar />
      <main className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 gap-3 p-3">
          <Monitor canvas={previewCanvas} label="Preview" tone="preview" name={previewName} />
          <TransitionColumn />
          <Monitor canvas={programCanvas} label="Program" tone="program" name={programName} />
        </div>
        <AudioPanel />
      </main>
      <InputStrip />
      <BottomBar />
      <StatusBar />
      <InputEditor />
      <SettingsDialog />
    </div>
  )
}
