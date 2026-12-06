// Nhật ký hiệu năng luôn bật (chi phí rất thấp): renderer gửi mẫu mỗi giây (nhịp frame, long task, heap), main thêm
// CPU/RAM từng tiến trình, CPU tổng, pin, màn hình; khi phát hiện giật thì chụp thêm tiến trình nặng + GPU trong
// một PowerShell nền (tối đa 1 lần / 10 giây). Toàn bộ ghi ra Documents\MTMix\logs\perf-*.jsonl.
import { app, powerMonitor, screen, shell, type BrowserWindow, type IpcMain } from 'electron'
import { execFile } from 'node:child_process'
import { promises as fsp } from 'node:fs'
import { cpus, constants as osConstants, release, setPriority, totalmem, version as osVersion } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@shared/ipc'
import { StallDetector, describeCauses, parseCapture, type CaptureResult, type RendererPerf } from '@shared/perf'
import type { PerfStallEvent } from '@shared/types'
import { CAPTURE_SCRIPT } from './captureScript'
import { PerfLogWriter } from './logWriter'

const SILENT_AFTER_MS = 2500
const CAPTURE_MIN_INTERVAL_MS = 10_000

export interface PerfServiceDeps {
  ipcMain: IpcMain
  getWindow: () => BrowserWindow | null
  isEnabled: () => boolean
}

export function perfLogDir(): string {
  return process.env['MTMIX_PERF_LOG_DIR'] || join(app.getPath('documents'), 'MTMix', 'logs')
}

interface CpuTimes {
  idle: number
  total: number
}
function readCpuTimes(): CpuTimes {
  let idle = 0
  let total = 0
  for (const c of cpus()) {
    idle += c.times.idle
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq
  }
  return { idle, total }
}

function run(file: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve) => {
    try {
      const child = execFile(file, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (_e, stdout) => resolve(String(stdout ?? '')))
      // Chụp xong phải rẻ: hạ ưu tiên để không tranh CPU với chính thứ đang bị giật.
      if (child.pid) {
        try {
          setPriority(child.pid, osConstants.priority.PRIORITY_BELOW_NORMAL)
        } catch {
          /* tiến trình đã thoát */
        }
      }
    } catch {
      resolve('')
    }
  })
}

export function startPerfService(deps: PerfServiceDeps): () => Promise<void> {
  const writer = new PerfLogWriter(perfLogDir(), new Date())
  const detector = new StallDetector()
  const cores = cpus().length
  let lastSampleAt = Date.now()
  let lastRenderer: RendererPerf | null = null
  let prevCpu = readCpuTimes()
  let onBattery: boolean | null = null
  let displaysInfo: Array<{ id: number; hz: number; primary: boolean }> = []
  let lastCaptureAt = 0
  let capturing = false
  let lastCapture: CaptureResult | null = null
  let started = false
  let lastStallAt = 0

  const safe = <T>(fn: () => T): T | null => {
    try {
      return fn()
    } catch {
      return null
    }
  }

  const describeDisplays = (): Array<Record<string, unknown>> => {
    const primary = screen.getPrimaryDisplay().id
    const all = screen.getAllDisplays()
    displaysInfo = all.map((d) => ({ id: d.id, hz: d.displayFrequency, primary: d.id === primary }))
    return all.map((d) => ({
      id: d.id,
      primary: d.id === primary,
      bounds: d.bounds,
      scaleFactor: d.scaleFactor,
      hz: d.displayFrequency,
      internal: d.internal
    }))
  }

  const logGpu = async (reason: string): Promise<void> => {
    const info = (await app.getGPUInfo('basic').catch(() => null)) as { gpuDevice?: unknown[] } | null
    writer.write('gpu', { reason, devices: info?.gpuDevice ?? null, features: safe(() => app.getGPUFeatureStatus()) })
  }

  const logDisplays = (reason: string): void => {
    writer.write('displays', { reason, displays: describeDisplays() })
    // Lúc mới mở GPU process chưa khởi tạo xong nên trạng thái tính năng chưa đúng: chờ một lúc.
    setTimeout(() => void logGpu(reason), reason === 'start' ? 8000 : 1500).unref()
  }

  const logStart = async (): Promise<void> => {
    const plan = await run('powercfg', ['/getactivescheme'], 3000)
    writer.write('start', {
      appVersion: app.getVersion(),
      electron: process.versions.electron,
      os: `${osVersion()} (${release()})`,
      cpu: cpus()[0]?.model.trim(),
      cores,
      totalMemMB: Math.round(totalmem() / 1048576),
      powerPlan: plan.trim().replace(/^.*:\s*/, '') || null,
      onBattery: safe(() => powerMonitor.isOnBatteryPower()),
      pid: process.pid
    })
    logDisplays('start')
  }

  const buildSec = (r: RendererPerf | null, now: number): Record<string, unknown> => {
    const times = readCpuTimes()
    const dTotal = times.total - prevCpu.total
    const sysCpuPct = dTotal > 0 ? Math.round((1 - (times.idle - prevCpu.idle) / dTotal) * 1000) / 10 : null
    prevCpu = times
    const procs = app.getAppMetrics().map((m) => ({
      type: m.type,
      pid: m.pid,
      cpu: Math.round(m.cpu.percentCPUUsage * 10) / 10,
      memMB: Math.round(m.memory.workingSetSize / 1024)
    }))
    const mem = process.getSystemMemoryInfo()
    onBattery = safe(() => powerMonitor.isOnBatteryPower())
    const outId = r?.outputDisplayId ?? null
    const outHz = outId === null ? null : (displaysInfo.find((d) => d.id === outId)?.hz ?? null)
    const thermal = safe(() => (powerMonitor as unknown as { getCurrentThermalState?: () => string }).getCurrentThermalState?.())
    return {
      sinceLastMs: now - lastSampleAt,
      r,
      app: { cpu: Math.round(procs.reduce((a, p) => a + p.cpu, 0) * 10) / 10, memMB: procs.reduce((a, p) => a + p.memMB, 0), procs },
      sys: { cpuPct: sysCpuPct, freeMB: Math.round(mem.free / 1024), totalMB: Math.round(mem.total / 1024) },
      battery: onBattery,
      ...(thermal && thermal !== 'unknown' ? { thermal } : {}),
      outHz
    }
  }

  const push = (e: PerfStallEvent): void => {
    const w = deps.getWindow()
    if (w && !w.isDestroyed()) w.webContents.send(IPC.perfStall, e)
  }

  const handle = (r: RendererPerf | null): void => {
    if (!started) return
    const now = Date.now()
    const sec = buildSec(r, now)
    lastSampleAt = now
    writer.write('sec', sec)
    {
      const a = sec['app'] as { cpu: number; memMB: number }
      const s = sec['sys'] as { cpuPct: number | null; freeMB: number; totalMB: number }
      const w = deps.getWindow()
      if (w && !w.isDestroyed()) w.webContents.send(IPC.perfStats, { appCpu: a.cpu, sysCpu: s.cpuPct, appMemMB: a.memMB, freeMB: s.freeMB, totalMB: s.totalMB })
    }
    const v = detector.update(r)
    // Giao diện tạm dừng nhưng Program vẫn đều: ghi riêng, không báo "Giật".
    if (v.uiPause) writer.write('uiPause', { raf: r?.raf, prog: r?.prog, visible: r?.visible })
    if (!v.stalled) return
    const sys = sec['sys'] as { cpuPct: number | null; freeMB: number; totalMB: number }
    const ctx = {
      sysCpuPct: sys.cpuPct,
      onBattery,
      outputHz: sec['outHz'] as number | null,
      gpuPct: lastCapture?.gpu.maxPct ?? null,
      topProcs: lastCapture?.top ?? null,
      freeMemPct: sys.totalMB > 0 ? (sys.freeMB / sys.totalMB) * 100 : null,
      longTaskMs: r?.longTasks.maxMs ?? 0
    }
    const causes = describeCauses(ctx)
    lastStallAt = now
    writer.write('stall', { reasons: v.reasons, newEpisode: v.newEpisode, causes, prog: r?.prog, raf: r?.raf, longTasks: r?.longTasks, sysCpuPct: sys.cpuPct, battery: onBattery, outHz: ctx.outputHz })
    push({ at: now, isNew: v.newEpisode, causes })
    if (process.platform === 'win32' && !capturing && now - lastCaptureAt >= CAPTURE_MIN_INTERVAL_MS) {
      lastCaptureAt = now
      capturing = true
      const enc = Buffer.from(CAPTURE_SCRIPT, 'utf16le').toString('base64')
      void run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], 20_000).then((out) => {
        capturing = false
        const cap = parseCapture(out, cores)
        lastCapture = cap
        const detailed = describeCauses({ ...ctx, gpuPct: cap.gpu.maxPct, topProcs: cap.top })
        writer.write('stallProcs', { forStallAt: new Date(now).toISOString(), top: cap.top, gpu: cap.gpu, causes: detailed })
        push({ at: lastStallAt, isNew: false, causes: detailed })
      })
    }
  }

  deps.ipcMain.on(IPC.perfSample, (_e, sample: unknown) => {
    if (!deps.isEnabled() || typeof sample !== 'object' || sample === null) return
    lastRenderer = sample as RendererPerf
    handle(lastRenderer)
  })
  deps.ipcMain.handle(IPC.perfOpenDir, async () => {
    const dir = perfLogDir()
    await fsp.mkdir(dir, { recursive: true })
    const err = await shell.openPath(dir)
    return err || dir
  })

  // Renderer treo cứng thì không còn mẫu nào gửi tới: coi sự im lặng là một lần giật.
  const watchdog = setInterval(() => {
    if (!started) return
    if (!deps.isEnabled()) {
      lastSampleAt = Date.now() // đang tắt: không tính im lặng là giật khi bật lại
      return
    }
    if (Date.now() - lastSampleAt > SILENT_AFTER_MS) handle(null)
  }, 1000)
  watchdog.unref()

  const onDisplay = (): void => {
    if (started && deps.isEnabled()) logDisplays('display-change')
  }
  screen.on('display-added', onDisplay)
  screen.on('display-removed', onDisplay)
  screen.on('display-metrics-changed', onDisplay)
  const onBat = (): void => writer.write('power', { onBattery: true })
  const onAc = (): void => writer.write('power', { onBattery: false })
  powerMonitor.on('on-battery', onBat)
  powerMonitor.on('on-ac', onAc)

  // Chỉ bắt đầu ghi khi cài đặt bật; mẫu đầu tiên của renderer mở file.
  const startTimer = setInterval(() => {
    if (started || !deps.isEnabled()) return
    started = true
    lastSampleAt = Date.now()
    void logStart()
    clearInterval(startTimer)
  }, 500)
  startTimer.unref()

  return async () => {
    clearInterval(watchdog)
    clearInterval(startTimer)
    screen.removeListener('display-added', onDisplay)
    screen.removeListener('display-removed', onDisplay)
    screen.removeListener('display-metrics-changed', onDisplay)
    powerMonitor.removeListener('on-battery', onBat)
    powerMonitor.removeListener('on-ac', onAc)
    writer.write('stop', {})
    await writer.close()
  }
}
