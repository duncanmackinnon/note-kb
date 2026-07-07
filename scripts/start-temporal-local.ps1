$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$workerRoot = Join-Path $repositoryRoot "services/worker"
$workerExecutable = Join-Path $workerRoot ".venv/Scripts/note-kb-temporal-worker.exe"
$runtimeDirectory = Join-Path $repositoryRoot "tmp/temporal-local"

$temporalCommand = Get-Command temporal -ErrorAction SilentlyContinue
$temporalExecutable = if ($temporalCommand) {
  $temporalCommand.Source
} else {
  Join-Path $HOME ".local/bin/temporal.exe"
}

if (-not (Test-Path -LiteralPath $temporalExecutable)) {
  throw "Temporal CLI is missing. Install it from https://docs.temporal.io/cli/setup-cli"
}

if (-not (Test-Path -LiteralPath $workerExecutable)) {
  throw "Worker environment is missing. Run 'uv sync --frozen --extra temporal --extra dev' in services/worker."
}

New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null

$serverListener = Get-NetTCPConnection -LocalPort 7233 -State Listen -ErrorAction SilentlyContinue
if (-not $serverListener) {
  $serverArguments = @(
    "server",
    "start-dev",
    "--db-filename",
    (Join-Path $runtimeDirectory "temporal.db"),
    "--ip",
    "127.0.0.1"
  )
  Start-Process `
    -FilePath $temporalExecutable `
    -ArgumentList $serverArguments `
    -WorkingDirectory $runtimeDirectory `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $runtimeDirectory "server.stdout.log") `
    -RedirectStandardError (Join-Path $runtimeDirectory "server.stderr.log")
}

$serverDeadline = (Get-Date).AddSeconds(45)
do {
  $serverListener = Get-NetTCPConnection -LocalPort 7233 -State Listen -ErrorAction SilentlyContinue
  if ($serverListener) { break }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $serverDeadline)

if (-not $serverListener) {
  throw "Temporal Local did not start. Inspect tmp/temporal-local/server.stderr.log."
}

$workerProcess = Get-Process -Name "note-kb-temporal-worker" -ErrorAction SilentlyContinue
if (-not $workerProcess) {
  $env:TEMPORAL_ADDRESS = "127.0.0.1:7233"
  $env:TEMPORAL_NAMESPACE = "default"
  $env:TEMPORAL_TLS = "false"
  $env:DEMO_MODE = "true"

  $workerProcess = Start-Process `
    -FilePath $workerExecutable `
    -WorkingDirectory $workerRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $runtimeDirectory "worker.stdout.log") `
    -RedirectStandardError (Join-Path $runtimeDirectory "worker.stderr.log") `
    -PassThru

  Start-Sleep -Seconds 3
  $workerProcess.Refresh()
  if ($workerProcess.HasExited) {
    throw "Temporal Worker exited during startup. Inspect tmp/temporal-local/worker.stderr.log."
  }
}

Write-Host "Temporal Local: http://localhost:8233"
Write-Host "gRPC endpoint: 127.0.0.1:7233"
Write-Host "Task Queue: lecture-processing"
Write-Host "Run: corepack pnpm temporal:local:smoke"
