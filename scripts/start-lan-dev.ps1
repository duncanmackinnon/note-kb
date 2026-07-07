param(
  [int]$Port = 3000,
  [string]$Hostname = "0.0.0.0"
)

$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$workerRoot = Join-Path $repositoryRoot "services/worker"
$runtimeDirectory = Join-Path $repositoryRoot "tmp/lan-dev"
$uvCacheDirectory = Join-Path $repositoryRoot ".uv-cache"
$tempDirectory = Join-Path $repositoryRoot ".tmp"

New-Item -ItemType Directory -Force -Path $runtimeDirectory | Out-Null
New-Item -ItemType Directory -Force -Path $uvCacheDirectory | Out-Null
New-Item -ItemType Directory -Force -Path $tempDirectory | Out-Null

$existingListener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  Select-Object -First 1

if ($existingListener) {
  $process = Get-Process -Id $existingListener.OwningProcess -ErrorAction SilentlyContinue
  $processName = if ($process) { $process.ProcessName } else { "unknown process" }
  throw "Port $Port is already in use by PID $($existingListener.OwningProcess) ($processName). Use 'corepack pnpm dev:lan -- -Port 3001' or 'corepack pnpm dev:lan:3001'."
}

$env:UV_CACHE_DIR = $uvCacheDirectory
$env:TMP = $tempDirectory
$env:TEMP = $tempDirectory

$workerStdout = Join-Path $runtimeDirectory "worker.stdout.log"
$workerStderr = Join-Path $runtimeDirectory "worker.stderr.log"

Remove-Item -LiteralPath $workerStdout, $workerStderr -Force -ErrorAction SilentlyContinue

Write-Host "Starting Note Tool queue worker..."
$workerJob = Start-Job `
  -Name "note-kb-lan-dev-worker" `
  -ScriptBlock {
    param(
      [string]$WorkerRoot,
      [string]$UvCacheDirectory,
      [string]$TempDirectory,
      [string]$StdoutPath,
      [string]$StderrPath
    )

    Set-Location -LiteralPath $WorkerRoot
    $env:UV_CACHE_DIR = $UvCacheDirectory
    $env:TMP = $TempDirectory
    $env:TEMP = $TempDirectory
    & uv run note-kb-worker queue-worker > $StdoutPath 2> $StderrPath
  } `
  -ArgumentList $workerRoot, $uvCacheDirectory, $tempDirectory, $workerStdout, $workerStderr

Start-Sleep -Seconds 2
if ($workerJob.State -ne "Running") {
  Write-Host "Worker exited during startup. stderr:"
  if (Test-Path -LiteralPath $workerStderr) {
    Get-Content -LiteralPath $workerStderr
  }
  Receive-Job -Job $workerJob -Keep
  throw "Queue worker failed to start."
}

try {
  Write-Host "Worker running as background job $($workerJob.Id). Logs: $runtimeDirectory"
  Write-Host "Starting web server on $Hostname`:$Port..."
  corepack pnpm --filter "@note-kb/web" dev --hostname $Hostname --port $Port
}
finally {
  if ($workerJob.State -eq "Running") {
    Write-Host "Stopping queue worker job $($workerJob.Id)..."
    Stop-Job -Job $workerJob
  }
  Remove-Job -Job $workerJob -Force
}
