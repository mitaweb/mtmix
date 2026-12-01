// Phần thuần của bước cài đặt: tham số NSIS, tham số + nội dung script PowerShell hoán đổi thư mục (bản zip).

/** Cờ giống electron-updater: --updated (giữ dữ liệu/shortcut), /S (im lặng), --force-run (mở lại app sau khi cài). */
export function buildNsisArgs(appDir: string): string[] {
  // NSIS: /D phải là tham số cuối, không có dấu nháy, không có "\" ở cuối.
  return ['--updated', '/S', '--force-run', `/D=${appDir.replace(/[\\/]+$/, '')}`]
}

export function encodeRelaunchArgs(args: string[]): string {
  return Buffer.from(JSON.stringify(args), 'utf8').toString('base64')
}

export function decodeRelaunchArgs(b64: string): string[] {
  try {
    const v: unknown = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export interface SwapParams {
  scriptPath: string
  pid: number
  appDir: string
  staging: string
  backup: string
  exeName: string
  relaunchArgs: string[]
  logPath: string
}

/** Mỗi giá trị là một đối số riêng của powershell.exe -File (không ghép vào chuỗi lệnh). */
export function buildSwapArgs(p: SwapParams): string[] {
  return [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    p.scriptPath,
    '-AppPid',
    String(p.pid),
    '-AppDir',
    p.appDir,
    '-Staging',
    p.staging,
    '-Backup',
    p.backup,
    '-ExeName',
    p.exeName,
    '-ArgsB64',
    encodeRelaunchArgs(p.relaunchArgs),
    '-LogPath',
    p.logPath
  ]
}

/** Dòng cuối script ghi vào log: 'ok' | 'rolled-back' | null (chưa xong / không có). */
export function lastUpdateResult(log: string): 'ok' | 'rolled-back' | null {
  const m = [...String(log ?? '').matchAll(/DONE (ok|rolled-back)\s*$/gm)]
  return m.length ? (m[m.length - 1][1] as 'ok' | 'rolled-back') : null
}

/**
 * Script tĩnh (không nội suy dữ liệu): chờ MTMix thoát → sao lưu thư mục app → robocopy /MIR bản mới đè lên →
 * lỗi thì khôi phục bản sao lưu → mở lại MTMix → dọn dẹp. Mã thoát robocopy < 8 là thành công.
 */
export const SWAP_SCRIPT = String.raw`param(
  [Parameter(Mandatory = $true)][int]$AppPid,
  [Parameter(Mandatory = $true)][string]$AppDir,
  [Parameter(Mandatory = $true)][string]$Staging,
  [Parameter(Mandatory = $true)][string]$Backup,
  [Parameter(Mandatory = $true)][string]$ExeName,
  [string]$ArgsB64 = '',
  [Parameter(Mandatory = $true)][string]$LogPath
)
$ErrorActionPreference = 'Stop'

function Write-Log([string]$Message) {
  try { Add-Content -LiteralPath $LogPath -Value ('{0:s} {1}' -f (Get-Date), $Message) -Encoding UTF8 } catch { }
}

function Sync-Folder([string]$From, [string]$To) {
  & robocopy.exe $From $To /MIR /R:5 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  return [int]$LASTEXITCODE
}

Write-Log ('start pid=' + $AppPid)

# 1) Chờ MTMix thoát hẳn, rồi chờ các tiến trình con còn giữ file trong thư mục app.
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Process -Id $AppPid -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 300 }
if (Get-Process -Id $AppPid -ErrorAction SilentlyContinue) {
  Write-Log 'FAILED: MTMix did not exit'
  Write-Log 'DONE rolled-back'
  exit 2
}
$prefix = $AppDir.TrimEnd('\') + '\'
$until = (Get-Date).AddSeconds(20)
do {
  $busy = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) })
  if ($busy.Count -eq 0) { break }
  Start-Sleep -Milliseconds 400
} while ((Get-Date) -lt $until)

# 2) Sao lưu -> ghi đè -> khôi phục nếu lỗi.
$backedUp = $false
$ok = $false
try {
  if (Test-Path -LiteralPath $Backup) { Remove-Item -LiteralPath $Backup -Recurse -Force }
  $rc = Sync-Folder $AppDir $Backup
  if ($rc -ge 8) { throw ('backup failed (robocopy ' + $rc + ')') }
  $backedUp = $true
  $rc = Sync-Folder $Staging $AppDir
  if ($rc -ge 8) { throw ('copy failed (robocopy ' + $rc + ')') }
  if (-not (Test-Path -LiteralPath (Join-Path $AppDir $ExeName))) { throw 'exe missing after copy' }
  $ok = $true
} catch {
  Write-Log ('FAILED: ' + $_.Exception.Message)
  if ($backedUp) {
    $rc = Sync-Folder $Backup $AppDir
    Write-Log ('rollback robocopy ' + $rc)
  }
}

# 3) Mở lại MTMix (bản mới, hoặc bản cũ nếu đã khôi phục).
try {
  $argList = @()
  if ($ArgsB64) {
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($ArgsB64))
    $parsed = ConvertFrom-Json -InputObject $json
    $argList = @(foreach ($a in @($parsed)) { '"' + ($a -replace '"', '\"') + '"' })
  }
  $exe = Join-Path $AppDir $ExeName
  if ($argList.Count -gt 0) { Start-Process -FilePath $exe -ArgumentList $argList -WorkingDirectory $AppDir }
  else { Start-Process -FilePath $exe -WorkingDirectory $AppDir }
} catch {
  Write-Log ('relaunch failed: ' + $_.Exception.Message)
}

# 4) Dọn dẹp.
if ($ok) {
  Remove-Item -LiteralPath $Backup -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $Staging -Recurse -Force -ErrorAction SilentlyContinue
  Write-Log 'DONE ok'
} else {
  Write-Log 'DONE rolled-back'
}
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
`

export interface InstallerLaunchParams {
  scriptPath: string
  pid: number
  installer: string
  appDir: string
  logPath: string
}

/**
 * NSIS của electron-builder tự taskkill /F mọi MTMix.exe còn chạy; nên không chạy installer ngay mà để một script
 * nhỏ chờ MTMix thoát hẳn rồi mới mở installer (cờ truyền nguyên văn dạng một chuỗi, /D không có nháy).
 */
export function buildInstallerLaunchArgs(p: InstallerLaunchParams): string[] {
  return [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    p.scriptPath,
    '-AppPid',
    String(p.pid),
    '-Installer',
    p.installer,
    '-InstallerArgs',
    buildNsisArgs(p.appDir).join(' '),
    '-LogPath',
    p.logPath
  ]
}

export const INSTALLER_SCRIPT = String.raw`param(
  [Parameter(Mandatory = $true)][int]$AppPid,
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$InstallerArgs,
  [Parameter(Mandatory = $true)][string]$LogPath
)
$ErrorActionPreference = 'Stop'
function Write-Log([string]$Message) {
  try { Add-Content -LiteralPath $LogPath -Value ('{0:s} {1}' -f (Get-Date), $Message) -Encoding UTF8 } catch { }
}
Write-Log ('installer launcher start pid=' + $AppPid)
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Process -Id $AppPid -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 300 }
if (Get-Process -Id $AppPid -ErrorAction SilentlyContinue) {
  Write-Log 'FAILED: MTMix did not exit'
  Write-Log 'DONE rolled-back'
  exit 2
}
try {
  Start-Process -FilePath $Installer -ArgumentList $InstallerArgs
  Write-Log 'DONE ok'
} catch {
  Write-Log ('FAILED: ' + $_.Exception.Message)
  Write-Log 'DONE rolled-back'
  exit 1
}
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
`

/**
 * Chạy helper tách khỏi MTMix: `cmd /c start` mở PowerShell trong console riêng nên vẫn sống sau khi MTMix thoát
 * (spawn detached trực tiếp powershell.exe trên Windows không chạy script). Vì đi qua cmd.exe nên từ chối giá trị
 * có ký tự cmd diễn giải.
 */
export function buildDetachedLaunch(
  powershell: string,
  args: string[]
): { ok: true; file: string; args: string[] } | { ok: false; bad: string } {
  const bad = [powershell, ...args].find((v) => /[&^%!"\r\n|<>]/.test(v))
  if (bad !== undefined) return { ok: false, bad }
  return { ok: true, file: 'cmd.exe', args: ['/d', '/c', 'start', '""', '/min', powershell, ...args] }
}
