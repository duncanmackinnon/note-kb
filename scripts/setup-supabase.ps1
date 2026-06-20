param(
  [switch]$Apply
)

$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repositoryRoot "apps/web/.env.local"

if (-not (Test-Path -LiteralPath $envPath)) {
  throw "Missing apps/web/.env.local"
}

$environment = @{}
Get-Content -LiteralPath $envPath | ForEach-Object {
  if ($_ -match "^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$") {
    $environment[$matches[1]] = $matches[2].Trim()
  }
}

$supabaseUrl = $environment["NEXT_PUBLIC_SUPABASE_URL"]
$publishableKey = $environment["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]

if (-not $supabaseUrl -or -not $publishableKey) {
  throw "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set."
}

$uri = [Uri]$supabaseUrl
$projectRef = $uri.Host.Split(".")[0]
if (-not $projectRef) {
  throw "Could not derive the Supabase project reference from NEXT_PUBLIC_SUPABASE_URL."
}

Push-Location $repositoryRoot
try {
  Write-Host "Linking Supabase project $projectRef..."
  & corepack pnpm exec supabase link --project-ref $projectRef
  if ($LASTEXITCODE -ne 0) { throw "Supabase project linking failed." }

  Write-Host "Checking pending migrations..."
  & corepack pnpm exec supabase db push --dry-run
  if ($LASTEXITCODE -ne 0) { throw "Supabase migration dry run failed." }

  if ($Apply) {
    Write-Host "Synchronizing hosted Supabase configuration..."
    & corepack pnpm exec supabase config push --project-ref $projectRef
    if ($LASTEXITCODE -ne 0) { throw "Supabase config push failed." }

    Write-Host "Applying pending migrations..."
    & corepack pnpm exec supabase db push --yes
    if ($LASTEXITCODE -ne 0) { throw "Supabase migration push failed." }

    Write-Host "Verifying required Storage buckets..."
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $storageOutput = (& corepack pnpm exec supabase storage ls --linked --experimental 2>$null) -join "`n"
    $storageExitCode = $LASTEXITCODE
    $ErrorActionPreference = $previousErrorActionPreference
    if ($storageExitCode -ne 0) { throw "Supabase Storage verification failed." }
    foreach ($bucket in @("raw-audio-temp", "derived-audio-temp", "course-materials", "exports")) {
      if ($storageOutput -notmatch [regex]::Escape($bucket)) {
        throw "Missing required Storage bucket: $bucket"
      }
    }

    Write-Host "Verifying the web integration..."
    & corepack pnpm --filter "@note-kb/web" supabase:verify
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  } else {
    Write-Host "Dry run complete. Use 'corepack pnpm supabase:setup:apply' to apply migrations."
  }
}
finally {
  Pop-Location
}
