$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$runtimeDirectory = Join-Path $repositoryRoot "tmp/temporal-local"
$inputPath = Join-Path $runtimeDirectory "smoke-input.json"
$smokeId = "temporal-smoke-" + (Get-Date -Format "yyyyMMddHHmmss")

$temporalCommand = Get-Command temporal -ErrorAction SilentlyContinue
$temporalExecutable = if ($temporalCommand) {
  $temporalCommand.Source
} else {
  Join-Path $HOME ".local/bin/temporal.exe"
}

if (-not (Test-Path -LiteralPath $temporalExecutable)) {
  throw "Temporal CLI is missing."
}

if (-not (Get-NetTCPConnection -LocalPort 7233 -State Listen -ErrorAction SilentlyContinue)) {
  throw "Temporal Local is not running. Run 'corepack pnpm temporal:local:start'."
}

New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null

$inputJson = @{
  lecture_id = $smokeId
  source_path = (Join-Path $runtimeDirectory "missing-demo.wav")
  work_dir = (Join-Path $runtimeDirectory "work/$smokeId")
  language = "en"
  vocabulary = @()
} | ConvertTo-Json

[System.IO.File]::WriteAllText(
  $inputPath,
  $inputJson,
  [System.Text.UTF8Encoding]::new($false)
)

& $temporalExecutable workflow execute `
  --address "127.0.0.1:7233" `
  --namespace "default" `
  --workflow-id "lecture:$smokeId`:v1" `
  --type "LectureProcessingWorkflow" `
  --task-queue "lecture-processing" `
  --input-file $inputPath `
  --run-timeout "2m"

if ($LASTEXITCODE -ne 0) {
  throw "Temporal smoke Workflow failed."
}
