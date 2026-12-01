import { describe, expect, it } from 'vitest'
import { buildDetachedLaunch, buildInstallerLaunchArgs, INSTALLER_SCRIPT, buildNsisArgs, buildSwapArgs, decodeRelaunchArgs, encodeRelaunchArgs, lastUpdateResult, SWAP_SCRIPT } from './install'

describe('buildNsisArgs', () => {
  it('runs the electron-builder installer silently, flags the update and relaunches', () => {
    expect(buildNsisArgs('C:\\Users\\An\\AppData\\Local\\Programs\\MTMix')).toEqual([
      '--updated',
      '/S',
      '--force-run',
      '/D=C:\\Users\\An\\AppData\\Local\\Programs\\MTMix'
    ])
  })

  it('keeps /D= last, unquoted, without a trailing backslash (NSIS requirement)', () => {
    const a = buildNsisArgs('D:\\My Apps\\MTMix\\')
    expect(a[a.length - 1]).toBe('/D=D:\\My Apps\\MTMix')
    expect(a.some((x) => x.includes('"'))).toBe(false)
  })
})

describe('buildSwapArgs', () => {
  const o = {
    scriptPath: 'C:\\T\\mtmix-update\\apply-update.ps1',
    pid: 4242,
    appDir: 'C:\\Apps\\MTMix',
    staging: 'C:\\T\\mtmix-update\\staging',
    backup: 'C:\\T\\mtmix-update\\backup',
    exeName: 'MTMix.exe',
    relaunchArgs: ['--user-data-dir=C:\\a b', '--x="y"'],
    logPath: 'C:\\T\\mtmix-update\\update.log'
  }

  it('passes every value as its own parameter, never spliced into a command string', () => {
    const a = buildSwapArgs(o)
    expect(a.slice(0, 6)).toEqual(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', o.scriptPath])
    const get = (name: string): string => a[a.indexOf(name) + 1]
    expect(get('-AppPid')).toBe('4242')
    expect(get('-AppDir')).toBe(o.appDir)
    expect(get('-Staging')).toBe(o.staging)
    expect(get('-Backup')).toBe(o.backup)
    expect(get('-ExeName')).toBe('MTMix.exe')
    expect(get('-LogPath')).toBe(o.logPath)
    expect(a).not.toContain('-Command')
  })

  it('round-trips awkward relaunch arguments through base64', () => {
    const a = buildSwapArgs(o)
    const b64 = a[a.indexOf('-ArgsB64') + 1]
    expect(b64).toMatch(/^[A-Za-z0-9+/=]+$/)
    expect(decodeRelaunchArgs(b64)).toEqual(o.relaunchArgs)
    expect(decodeRelaunchArgs(encodeRelaunchArgs([]))).toEqual([])
    expect(decodeRelaunchArgs('%%%')).toEqual([])
  })
})

describe('SWAP_SCRIPT', () => {
  it('is static text: waits for the pid, backs up, mirrors, rolls back, relaunches', () => {
    expect(SWAP_SCRIPT).toMatch(/param\(/)
    for (const p of ['AppPid', 'AppDir', 'Staging', 'Backup', 'ExeName', 'ArgsB64', 'LogPath']) expect(SWAP_SCRIPT).toContain(`$${p}`)
    expect(SWAP_SCRIPT).toMatch(/Get-Process -Id \$AppPid/)
    expect(SWAP_SCRIPT).toMatch(/robocopy/i)
    expect(SWAP_SCRIPT).toMatch(/rolled-back/)
    expect(SWAP_SCRIPT).toMatch(/Start-Process/)
    expect(SWAP_SCRIPT).not.toMatch(/Invoke-Expression|iex /i)
  })

  it('never rolls back from a backup that did not finish', () => {
    const restore = SWAP_SCRIPT.indexOf('Sync-Folder $Backup $AppDir')
    expect(restore).toBeGreaterThan(-1)
    expect(SWAP_SCRIPT.lastIndexOf('if ($backedUp) {', restore)).toBeGreaterThan(SWAP_SCRIPT.lastIndexOf('} catch {', restore))
  })
})

describe('lastUpdateResult', () => {
  it('reads the final marker the helper script writes', () => {
    expect(lastUpdateResult('2026 start\n2026 DONE ok\n')).toBe('ok')
    expect(lastUpdateResult('2026 FAILED: copy failed (16)\n2026 DONE rolled-back\n')).toBe('rolled-back')
    expect(lastUpdateResult('2026 start\n')).toBeNull()
    expect(lastUpdateResult('')).toBeNull()
  })
})

describe('installer launcher (waits for MTMix to exit so NSIS never has to kill it)', () => {
  it('passes the NSIS flags as one verbatim string parameter', () => {
    const a = buildInstallerLaunchArgs({
      scriptPath: 'C:\\T\\run.ps1',
      pid: 77,
      installer: 'C:\\T\\MTMix-Setup-0.2.0.exe',
      appDir: 'D:\\My Apps\\MTMix',
      logPath: 'C:\\T\\update.log'
    })
    const get = (n: string): string => a[a.indexOf(n) + 1]
    expect(get('-AppPid')).toBe('77')
    expect(get('-Installer')).toBe('C:\\T\\MTMix-Setup-0.2.0.exe')
    expect(get('-InstallerArgs')).toBe('--updated /S --force-run /D=D:\\My Apps\\MTMix')
    expect(a).not.toContain('-Command')
  })

  it('script waits for the pid before starting the installer', () => {
    const wait = INSTALLER_SCRIPT.indexOf('Get-Process -Id $AppPid')
    const run = INSTALLER_SCRIPT.indexOf('Start-Process')
    expect(wait).toBeGreaterThan(-1)
    expect(run).toBeGreaterThan(wait)
    expect(INSTALLER_SCRIPT).not.toMatch(/Invoke-Expression|iex /i)
  })
})

describe('buildDetachedLaunch (cmd start keeps the helper alive after MTMix exits)', () => {
  const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'

  it('starts the helper in its own minimised console through cmd start', () => {
    const r = buildDetachedLaunch(ps, ['-File', 'C:\\Temp x\\a.ps1', '-AppPid', '12'])
    expect(r).toEqual({ ok: true, file: 'cmd.exe', args: ['/d', '/c', 'start', '""', '/min', ps, '-File', 'C:\\Temp x\\a.ps1', '-AppPid', '12'] })
  })

  it('refuses values cmd.exe would interpret (& ^ % ! quotes, newlines)', () => {
    for (const bad of ['C:\\A & B\\x', 'C:\\50%\\x', 'C:\\a^b', 'C:\\hi!\\x', 'C:\\"q"\\x', 'a\nb']) {
      expect(buildDetachedLaunch(ps, ['-File', bad]).ok).toBe(false)
    }
  })
})
