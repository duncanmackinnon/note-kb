$ErrorActionPreference = "Stop"

$requirements = @(
  @{ Name = "Node.js"; Command = "node"; Arguments = @("--version"); Required = $true },
  @{ Name = "Python 3.12"; Command = "python3.12"; Arguments = @("--version"); Required = $true },
  @{ Name = "uv"; Command = "uv"; Arguments = @("--version"); Required = $true },
  @{ Name = "GitHub CLI"; Command = "gh"; Arguments = @("--version"); Required = $true },
  @{ Name = "Vercel CLI"; Command = "vercel"; Arguments = @("--version"); Required = $false },
  @{ Name = "Docker"; Command = "docker"; Arguments = @("--version"); Required = $false }
)

$failed = $false

$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if ($pnpm) {
  $pnpmVersion = (& pnpm --version 2>&1 | Select-Object -First 1)
  Write-Host ("{0,-16} {1}" -f "pnpm", $pnpmVersion)
} else {
  $corepack = Get-Command corepack -ErrorAction SilentlyContinue
  if ($corepack) {
    $pnpmVersion = (& corepack pnpm --version 2>&1 | Select-Object -First 1)
    Write-Host ("{0,-16} {1} (via Corepack)" -f "pnpm", $pnpmVersion)
  } else {
    Write-Host ("{0,-16} {1}" -f "pnpm", "MISSING")
    $failed = $true
  }
}

foreach ($requirement in $requirements) {
  $command = Get-Command $requirement.Command -ErrorAction SilentlyContinue
  if (-not $command) {
    $status = if ($requirement.Required) { "MISSING" } else { "optional" }
    Write-Host ("{0,-16} {1}" -f $requirement.Name, $status)
    if ($requirement.Required) { $failed = $true }
    continue
  }

  try {
    $version = (& $requirement.Command @($requirement.Arguments) 2>&1 | Select-Object -First 1)
    Write-Host ("{0,-16} {1}" -f $requirement.Name, $version)
  } catch {
    $status = if ($requirement.Required) { "ERROR" } else { "optional error" }
    Write-Host ("{0,-16} {1}" -f $requirement.Name, $status)
    if ($requirement.Required) { $failed = $true }
  }
}

Write-Host ""
Write-Host "Local GPU/CUDA: not required and intentionally not checked."
Write-Host "Docker is only needed for optional local Supabase/RLS tests."
Write-Host "FFmpeg is installed in cloud media images, not required by the app client."

if ($failed) {
  exit 1
}
