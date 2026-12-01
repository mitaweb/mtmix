import { useEffect } from 'react'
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

export function App() {
  const programName = useStore((s) => s.production.inputs.find((i) => i.id === s.production.programId)?.name ?? 'Trống')
  const previewName = useStore((s) => s.production.inputs.find((i) => i.id === s.production.previewId)?.name ?? 'Trống')
  const loadSettings = useStore((s) => s.loadSettings)

  useShortcuts()

  useEffect(() => {
    startEngine()
    void loadSettings()
    return stopEngine
  }, [loadSettings])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent): void => {
      if (useStore.getState().dirty) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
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
