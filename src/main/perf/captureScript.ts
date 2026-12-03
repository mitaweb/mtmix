// Chụp tiến trình nặng + GPU quanh lúc giật: hai ảnh chụp CIM cách nhau 1 giây (tên lớp WMI luôn tiếng Anh,
// khác Get-Counter vốn phụ thuộc ngôn ngữ Windows). Chạy nền trong một PowerShell con, không chặn UI.
export const CAPTURE_SCRIPT = `
$ErrorActionPreference='SilentlyContinue'
$pc='Win32_PerfRawData_PerfProc_Process'
$gc='Win32_PerfRawData_GPUPerformanceCounters_GPUEngine'
$a=Get-CimInstance -ClassName $pc -Property Name,IDProcess,PercentProcessorTime,Timestamp_Sys100NS
$ga=Get-CimInstance -ClassName $gc -Property Name,UtilizationPercentage,Timestamp_Sys100NS
Start-Sleep -Milliseconds 1000
$b=Get-CimInstance -ClassName $pc -Property Name,IDProcess,PercentProcessorTime,Timestamp_Sys100NS
$gb=Get-CimInstance -ClassName $gc -Property Name,UtilizationPercentage,Timestamp_Sys100NS
$m=@{}
foreach($x in $a){$m["$($x.IDProcess)|$($x.Name)"]=$x}
$p=New-Object System.Collections.ArrayList
foreach($y in $b){
  if($y.Name -eq '_Total' -or $y.Name -eq 'Idle'){continue}
  $x=$m["$($y.IDProcess)|$($y.Name)"]; if(-not $x){continue}
  $dt=$y.Timestamp_Sys100NS-$x.Timestamp_Sys100NS; if($dt -le 0){continue}
  $v=100.0*($y.PercentProcessorTime-$x.PercentProcessorTime)/$dt
  if($v -ge 0.5){[void]$p.Add(@($y.Name,[int]$y.IDProcess,[math]::Round($v,1)))}
}
$gm=@{}
foreach($x in $ga){$gm[$x.Name]=$x}
$g=New-Object System.Collections.ArrayList
foreach($y in $gb){
  $x=$gm[$y.Name]; if(-not $x){continue}
  $dt=$y.Timestamp_Sys100NS-$x.Timestamp_Sys100NS; if($dt -le 0){continue}
  $v=100.0*($y.UtilizationPercentage-$x.UtilizationPercentage)/$dt
  if($v -ge 0.5){[void]$g.Add(@($y.Name,[math]::Round($v,1)))}
}
@{p=$p;g=$g} | ConvertTo-Json -Compress -Depth 4
`
