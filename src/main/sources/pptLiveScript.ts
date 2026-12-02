/**
 * Script PowerShell chạy lâu dài (một tiến trình cho mỗi input PowerPoint trực tiếp), điều khiển PowerPoint qua COM.
 * - Đường dẫn tệp nhận qua tham số -Path (không nội suy vào mã script → không bị injection).
 * - stdin: mỗi dòng một lệnh JSON {"cmd":"start|next|previous|first|last|goto|black|white|resume|end|quit"}.
 * - stdout: mỗi dòng một JSON {"event":"state",...} hoặc {"event":"error","code","message"} (xem shared/pptLive.ts).
 * - Chỉ dùng ký tự ASCII và không dùng dấu gạch chéo ngược / backtick để nhúng vào template string an toàn.
 *
 * Cửa sổ trình chiếu: ShowType = ppShowTypeSpeaker (toàn màn hình, không có thanh cuộn/viền như chế độ "cửa sổ" của PowerPoint,
 * chế độ đó có thanh cuộn nên không dùng được). Ngay khi cửa sổ (lớp screenClass) xuất hiện ta đặt nó về (0,0), kích thước = slide
 * (vừa trong 1920x1080) và đẩy xuống đáy z-order: nó nằm sau MTMix nhưng không bị minimize nên Windows Graphics Capture
 * (ffmpeg gfxcapture, xem pptCapture.ts) vẫn quay được. Có thể thấy cửa sổ nháy toàn màn hình khoảng 1 giây lúc bắt đầu.
 */
export function buildLiveScript(): string {
  return `param(
  [Parameter(Mandatory = $true)][string]$Path,
  [int]$MaxWidth = 1920,
  [int]$MaxHeight = 1080
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class MtWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool RedrawWindow(IntPtr h, IntPtr r, IntPtr g, uint f);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint k, byte a, uint f);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  public static uint PidOf(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static List<long> Find(string cls, string cls2) {
    var r = new List<long>();
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetClassName(h, sb, 256); string cn = sb.ToString(); if ((cn == cls || cn == cls2) && IsWindowVisible(h)) r.Add(h.ToInt64()); return true; }, IntPtr.Zero);
    return r;
  }
}
"@
[void][MtWin]::SetProcessDPIAware()

$script:app = $null
$script:pres = $null
$script:ownsPres = $false
$script:startedApp = $false
$script:win = $null
$script:hwnd = [long]0
$script:phase = 'opening'
$script:lastJson = ''
$script:winW = 0
$script:winH = 0
$script:lastCount = 0
$script:view = $null
$script:pending = $null
# Cache trang thai (cap nhat ngoai duong lenh): lenh dieu huong KHONG doc COM truoc khi bam.
$script:cur = @{ slide = 0; clickIndex = 0; clickCount = 0; notes = ''; title = '' }
$script:dirty = $false
$script:needClick = $false
$script:needNotes = $false
$script:slowClock = [System.Diagnostics.Stopwatch]::StartNew()

function Emit($o) {
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}
function Send-Error([string]$code, [string]$msg) {
  Emit ([ordered]@{ event = 'error'; code = $code; message = $msg })
}
function Get-Title() {
  if ($script:hwnd -ne 0) { return [MtWin]::Title([IntPtr]$script:hwnd) }
  return ''
}

function Get-View() {
  if (-not $script:view -and $script:win) { try { $script:view = $script:win.View } catch { $script:view = $null } }
  return $script:view
}

function Set-Ended() {
  $script:win = $null
  $script:view = $null
  $script:hwnd = [long]0
  $script:phase = 'ended'
}

# Doc nhanh (State, SlideIndex, ClickIndex). Chay luc ranh; dung som neu co lenh dang cho (tra ve $false) de lenh khong phai doi.
function Update-Fast() {
  if (-not $script:win) { return $true }
  if ($script:hwnd -ne 0 -and -not [MtWin]::IsWindow([IntPtr]$script:hwnd)) { Set-Ended; return $true }
  $v = Get-View
  if ($v -eq $null) { Set-Ended; return $true }
  try {
    $st = [int]$v.State
    $name = 'running'
    if ($st -eq 2) { $name = 'paused' } elseif ($st -eq 3) { $name = 'black' } elseif ($st -eq 4) { $name = 'white' } elseif ($st -eq 5) { $name = 'done' }
    $script:phase = $name
    if ($st -eq 5) {
      $script:cur.slide = $script:lastCount
      $script:cur.clickIndex = 0
      $script:cur.clickCount = 0
      return $true
    }
    if ($script:pending.IsCompleted) { return $false }
    $sl = [int]$v.Slide.SlideIndex
    if ($sl -ne $script:cur.slide) {
      $script:cur.slide = $sl
      $script:cur.notes = ''
      $script:needNotes = $true
      $script:needClick = $true
    }
    if ($script:pending.IsCompleted) { return $false }
    $script:cur.clickIndex = [int]$v.GetClickIndex()
  } catch {
    Set-Ended
  }
  return $true
}

# Doc cham (so click, ghi chu, tieu de, so slide, co "da luu"): mot buoc moi lan goi, chi khi ranh.
function Update-Slow() {
  if (-not $script:win) { return $false }
  $v = Get-View
  if ($v -eq $null) { return $false }
  if ($script:needClick) {
    $script:needClick = $false
    try { $script:cur.clickCount = [int]$v.GetClickCount() } catch { }
    return $true
  }
  if ($script:needNotes) {
    $sl = [int]$script:cur.slide
    $txt = Get-Notes $sl
    if ($txt -ne $null) { $script:cur.notes = $txt; $script:needNotes = $false }
    return $true
  }
  if ($script:slowClock.ElapsedMilliseconds -ge 2000) {
    $script:slowClock.Restart()
    $script:cur.title = Get-Title
    if ($script:pres -and $script:ownsPres) { try { $script:pres.Saved = -1 } catch { } }
    if ($script:pres) { try { $n = [int]$script:pres.Slides.Count; if ($n -gt 0) { $script:lastCount = $n } } catch { } }
    return $true
  }
  return $false
}

function Read-State() {
  $s = [ordered]@{ event = 'state'; state = $script:phase; slide = 0; count = $script:lastCount; clickIndex = 0; clickCount = 0; title = ''; hwnd = [long]0 }
  if ($script:win) {
    $s.state = $script:phase
    $s.slide = $script:cur.slide
    $s.clickIndex = $script:cur.clickIndex
    $s.clickCount = $script:cur.clickCount
    $s.hwnd = $script:hwnd
    $s.title = $script:cur.title
    if ($script:phase -ne 'done') { $s.notes = $script:cur.notes }
  }
  return $s
}

function Publish([bool]$force) {
  $s = Read-State
  $j = $s | ConvertTo-Json -Compress
  if ($force -or $j -ne $script:lastJson) {
    $script:lastJson = $j
    [Console]::Out.WriteLine($j)
    [Console]::Out.Flush()
  }
}

function Emit-Outline() {
  $titles = @()
  try {
    $n = [int]$script:pres.Slides.Count
    for ($i = 1; $i -le $n; $i++) {
      $t = ''
      try { $sl = $script:pres.Slides.Item($i); if ($sl.Shapes.HasTitle -ne 0) { $t = [string]$sl.Shapes.Title.TextFrame.TextRange.Text } } catch { }
      $titles += $t
    }
  } catch { }
  Emit ([ordered]@{ event = 'outline'; titles = @($titles) })
}

function Get-Notes([int]$idx) {
  $txt = ''
  try {
    foreach ($sh in $script:pres.Slides.Item($idx).NotesPage.Shapes) {
      if ($script:pending.IsCompleted) { return $null }
      if ($sh.Type -eq 14 -and $sh.PlaceholderFormat.Type -eq 2) { $txt = [string]$sh.TextFrame.TextRange.Text; break }
    }
  } catch { }
  if ($txt.Length -gt 2000) { $txt = $txt.Substring(0, 2000) }
  return $txt
}

function Open-Presentation() {
  $exists = $false
  try { $exists = Test-Path -LiteralPath $Path } catch { $exists = $false }
  if (-not $exists) { Send-Error 'not-found' ''; return $false }
  if ($script:app) { try { [void]$script:app.Name } catch { $script:app = $null } }
  if (-not $script:app) {
    $running = [bool](Get-Process -Name POWERPNT -ErrorAction SilentlyContinue)
    try { $script:app = New-Object -ComObject PowerPoint.Application } catch { Send-Error 'no-ppt' $_.Exception.Message; return $false }
    if (-not $running) { $script:startedApp = $true }
  }
  $script:pres = $null
  $full = (Resolve-Path -LiteralPath $Path).ProviderPath
  try {
    foreach ($p in $script:app.Presentations) {
      if ($p.FullName -ieq $full) { $script:pres = $p; $script:ownsPres = $false; break }
    }
  } catch { }
  if (-not $script:pres) {
    $pvBefore = 0
    try { $pvBefore = [int]$script:app.ProtectedViewWindows.Count } catch { }
    $opened = $null
    $openErr = ''
    try {
      # Open(FileName, ReadOnly = msoTrue, Untitled = msoFalse, WithWindow = msoFalse)
      $opened = $script:app.Presentations.Open($full, -1, 0, 0)
    } catch { $openErr = $_.Exception.Message }
    $pvAfter = 0
    try { $pvAfter = [int]$script:app.ProtectedViewWindows.Count } catch { }
    if ($pvAfter -gt $pvBefore) {
      try { $script:app.ProtectedViewWindows.Item($pvAfter).Close() } catch { }
      Send-Error 'protected' ''
      return $false
    }
    if (-not $opened) {
      Send-Error 'open-failed' $openErr
      return $false
    }
    $script:pres = $opened
    $script:ownsPres = $true
  }
  try { $n = [int]$script:pres.Slides.Count; if ($n -gt 0) { $script:lastCount = $n } } catch { }
  return $true
}

function Get-FitSize() {
  $pw = 16.0; $ph = 9.0
  try { $pw = [double]$script:pres.PageSetup.SlideWidth; $ph = [double]$script:pres.PageSetup.SlideHeight } catch { }
  if ($pw -le 0 -or $ph -le 0) { $pw = 16.0; $ph = 9.0 }
  $boxW = [double]$MaxWidth; $boxH = [double]$MaxHeight
  $sw = [MtWin]::GetSystemMetrics(0); $sh = [MtWin]::GetSystemMetrics(1)
  if ($sw -gt 0 -and $sw -lt $boxW) { $boxW = [double]$sw }
  if ($sh -gt 0 -and $sh -lt $boxH) { $boxH = [double]$sh }
  $k = [Math]::Min($boxW / $pw, $boxH / $ph)
  $script:winW = [int]([Math]::Floor($pw * $k / 2) * 2)
  $script:winH = [int]([Math]::Floor($ph * $k / 2) * 2)
}

function Place-Window() {
  if ($script:hwnd -eq 0) { return }
  $h = [IntPtr]$script:hwnd
  if ([MtWin]::IsIconic($h)) { [void][MtWin]::ShowWindow($h, 9) }
  $st = [MtWin]::GetWindowLong($h, -16)
  # Bo thanh tieu de + vien (WS_CAPTION, WS_THICKFRAME, WS_SYSMENU, WS_MINIMIZEBOX, WS_MAXIMIZEBOX): client = cua so.
  $want = $st -band (-bnot 0x00CF0000)
  if ($want -ne $st) { [void][MtWin]::SetWindowLong($h, -16, $want) }
  # Bam xuyen qua (WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE): bam nham vao cua so trinh chieu khong
  # tam dung video / khong lay focus (lay focus roi bi che thi PowerPoint ngung ve -> hinh den). Alpha 255 = van ve du.
  $ex = [MtWin]::GetWindowLong($h, -20)
  $wantEx = $ex -bor 0x00080000 -bor 0x00000020 -bor 0x08000000
  if ($wantEx -ne $ex) { [void][MtWin]::SetWindowLong($h, -20, $wantEx); [void][MtWin]::SetLayeredWindowAttributes($h, 0, 255, 2) }
  # HWND_BOTTOM, SWP_NOACTIVATE | SWP_FRAMECHANGED
  [void][MtWin]::SetWindowPos($h, [IntPtr]1, 0, 0, $script:winW, $script:winH, 0x0030)
}

function Fix-Window() {
  if ($script:hwnd -eq 0) { return }
  $h = [IntPtr]$script:hwnd
  $r = New-Object MtWin+RECT
  [void][MtWin]::GetClientRect($h, [ref]$r)
  if ([MtWin]::IsIconic($h) -or $r.Right -ne $script:winW -or $r.Bottom -ne $script:winH) { Place-Window }
}

function Find-ShowWindow($before, [string]$name) {
  $ids = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $cands = @()
  foreach ($h in [MtWin]::Find('PPTFrameClass', 'screenClass')) {
    if ($before -contains $h) { continue }
    if ($ids -notcontains [int][MtWin]::PidOf([IntPtr]$h)) { continue }
    $cands += $h
  }
  foreach ($h in $cands) { if ([MtWin]::Title([IntPtr]$h).Contains($name)) { return [long]$h } }
  if ($cands.Count -gt 0) { return [long]$cands[0] }
  # PowerPoint co the dung lai cua so cu cho lan chieu thu hai: khop theo ten tep.
  foreach ($h in [MtWin]::Find('PPTFrameClass', 'screenClass')) {
    if ($ids -contains [int][MtWin]::PidOf([IntPtr]$h) -and [MtWin]::Title([IntPtr]$h).Contains($name)) { return [long]$h }
  }
  return [long]0
}

function Start-Show([int]$slide) {
  $before = @([MtWin]::Find('PPTFrameClass', 'screenClass'))
  $ss = $script:pres.SlideShowSettings
  $ss.ShowType = 1
  $ss.LoopUntilStopped = 0
  $ss.ShowWithAnimation = -1
  $ss.ShowWithNarration = -1
  $ss.RangeType = 1
  $ret = $null
  try { $ret = $ss.Run() } catch { Send-Error 'run-failed' $_.Exception.Message; return }
  $w = $null
  for ($i = 0; $i -lt 80 -and -not $w; $i++) {
    try { $w = $script:pres.SlideShowWindow } catch { $w = $null }
    if (-not $w) { Start-Sleep -Milliseconds 100 }
  }
  if (-not $w) { $w = $ret }
  if (-not $w) { Send-Error 'run-failed' 'no slide show window'; return }
  $script:win = $w
  $script:view = $null
  $script:cur = @{ slide = 0; clickIndex = 0; clickCount = 0; notes = ''; title = '' }
  $script:needClick = $true
  $script:needNotes = $true
  $script:slowClock.Restart()
  $script:cur.title = ''
  $hw = [long]0
  for ($i = 0; $i -lt 50 -and $hw -eq 0; $i++) {
    $hw = Find-ShowWindow $before ([string]$script:pres.Name)
    if ($hw -eq 0) { Start-Sleep -Milliseconds 100 }
  }
  $script:hwnd = $hw
  Get-FitSize
  Place-Window
  if ($slide -gt 1) {
    try { $n = [int]$script:pres.Slides.Count; if ($slide -gt $n) { $slide = $n }; (Get-View).GotoSlide($slide) } catch { }
  }
  $script:phase = 'running'
  $script:cur.title = Get-Title
  [void](Update-Fast)
}

function Resume-Show($v) {
  # Chi doc COM khi bo nho dem noi dang den/trang (khong ton mot lan goi COM cho moi lan bam).
  if ($script:phase -ne 'black' -and $script:phase -ne 'white') { return $false }
  try { if ([int]$v.State -eq 3 -or [int]$v.State -eq 4) { $v.State = 1; $script:phase = 'running'; return $true } } catch { }
  return $false
}

function Handle-Cmd($c) {
  $cmd = [string]$c.cmd
  if ($cmd -eq 'start') {
    if ($script:win -eq $null) {
      # Khi cuoi show, PowerPoint dong tep da mo ngam: mo lai neu can.
      $okPres = $false
      if ($script:pres) { try { $okPres = ([int]$script:pres.Slides.Count -gt 0) } catch { $okPres = $false } }
      if (-not $okPres) { if (-not (Open-Presentation)) { return } }
      $n = 1
      try { $n = [int]$c.slide } catch { }
      Start-Show $n
    } else { Place-Window }
    return
  }
  if ($cmd -eq 'nudge') {
    # Buoc WGC phat them mot khung (gfxcapture tre mot khung khi noi dung dung yen): ve lai cua so, khong doi noi dung.
    if ($script:hwnd -ne 0) { [void][MtWin]::RedrawWindow([IntPtr]$script:hwnd, [IntPtr]::Zero, [IntPtr]::Zero, 0x0181) }
    return
  }
  if ($cmd -eq 'end') {
    if ($script:win) { try { $script:win.View.Exit() } catch { } }
    Set-Ended
    return
  }
  if ($script:win -eq $null) { return }
  $v = Get-View
  if ($v -eq $null) { return }
  # Lenh dieu huong: goi COM ngay, khong doc truoc (moi lan doc co the ton 80-480 ms khi slide co video/hieu ung).
  switch ($cmd) {
    'next' {
      if (Resume-Show $v) { return }
      # Gan slide cuoi (bo nho dem co the tre vai buoc): doc that de khong bam tiep o slide cuoi het animation
      # (tranh man hinh "het slide" cua PowerPoint).
      if ($script:lastCount -gt 0 -and $script:cur.slide -ge ($script:lastCount - 4)) {
        $slide = [int]$v.Slide.SlideIndex
        if ($slide -ge $script:lastCount -and [int]$v.GetClickIndex() -ge [int]$v.GetClickCount()) { return }
      }
      $v.Next()
    }
    'previous' { if (Resume-Show $v) { return }; $v.Previous() }
    'first' { [void](Resume-Show $v); $v.First() }
    'last' { [void](Resume-Show $v); $v.Last() }
    'goto' {
      [void](Resume-Show $v)
      $n = [int]$c.n
      $count = [int]$script:pres.Slides.Count
      if ($n -lt 1) { $n = 1 }
      if ($n -gt $count) { $n = $count }
      $v.GotoSlide($n)
    }
    'black' { $v.State = 3; $script:phase = 'black' }
    'white' { $v.State = 4; $script:phase = 'white' }
    'resume' { $v.State = 1; $script:phase = 'running' }
  }
}

function Close-All() {
  try { if ($script:win) { $script:win.View.Exit() } } catch { }
  try { if ($script:pres -and $script:ownsPres) { $script:pres.Saved = -1; $script:pres.Close() } } catch { }
  # Chi thoat PowerPoint neu chinh ta khoi dong no va khong con tep nao khac dang mo.
  try { if ($script:app -and $script:startedApp -and [int]$script:app.Presentations.Count -eq 0) { $script:app.Quit() } } catch { }
  $script:win = $null
  $script:view = $null
  $script:pres = $null
  $script:app = $null
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}

try {
  Emit ([ordered]@{ event = 'state'; state = 'opening'; slide = 0; count = 0; clickIndex = 0; clickCount = 0; title = ''; hwnd = [long]0 })
  if (-not (Open-Presentation)) { exit 1 }
  $script:phase = 'idle'
  Emit-Outline
  Publish $true
  $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
  $script:pending = $reader.ReadLineAsync()
  $clock = [System.Diagnostics.Stopwatch]::StartNew()
  $quit = $false
  $navCmds = @('next', 'previous', 'first', 'last', 'goto')
  while (-not $quit) {
    # 1) Lenh luon di truoc: thuc thi ngay, bao ack, roi quay lai kiem tra lenh ke tiep (khong doc trang thai o day).
    if ($script:pending.IsCompleted) {
      $line = $script:pending.Result
      if ($line -eq $null) { break }
      $script:pending = $reader.ReadLineAsync()
      if ($line.Trim().Length -gt 0) {
        $cmdName = ''
        try {
          $c = $line | ConvertFrom-Json
          $cmdName = [string]$c.cmd
          if ($cmdName -eq 'quit') { $quit = $true } else { Handle-Cmd $c }
        } catch { Send-Error 'command-failed' ($_.Exception.Message + ' [line ' + $_.InvocationInfo.ScriptLineNumber + ']') }
        if ($navCmds -contains $cmdName) {
          Emit ([ordered]@{ event = 'ack' })
          $script:dirty = $true
        } elseif ($cmdName -ne 'nudge' -and $cmdName -ne 'quit') {
          [void](Update-Fast)
          Publish $true
        }
      }
      continue
    }
    # 2) Doc trang thai luc ranh: sau lenh dieu huong (dirty) hoac moi 500 ms; moi buoc COM kiem tra lai lenh dang cho.
    $did = $false
    if ($clock.ElapsedMilliseconds -ge 500) {
      $clock.Restart()
      try { Fix-Window } catch { }
      $script:dirty = $true
    }
    if ($script:dirty) {
      if (Update-Fast) { $script:dirty = $false; Publish $false }
      $did = $true
    } elseif (Update-Slow) {
      Publish $false
      $did = $true
    }
    if (-not $did) { Start-Sleep -Milliseconds 15 }
  }
} finally {
  Close-All
}
`
}
