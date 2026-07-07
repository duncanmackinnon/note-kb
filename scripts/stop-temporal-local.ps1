$ErrorActionPreference = "Stop"

$allProcesses = Get-CimInstance Win32_Process
$childrenByParent = @{}
foreach ($process in $allProcesses) {
  if (-not $childrenByParent.ContainsKey($process.ParentProcessId)) {
    $childrenByParent[$process.ParentProcessId] = @()
  }
  $childrenByParent[$process.ParentProcessId] += $process.ProcessId
}

function Stop-ProcessTree([int]$ProcessId) {
  if ($childrenByParent.ContainsKey($ProcessId)) {
    foreach ($childId in $childrenByParent[$ProcessId]) {
      Stop-ProcessTree $childId
    }
  }
  Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
}

Get-Process -Name "note-kb-temporal-worker" -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-ProcessTree $_.Id }

$listener = Get-NetTCPConnection -LocalPort 7233 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
  $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
  if ($process -and $process.ProcessName -eq "temporal") {
    Stop-Process -Id $process.Id -Force
  }
}

Write-Host "Temporal Local and the Note Tool Temporal Worker are stopped."
