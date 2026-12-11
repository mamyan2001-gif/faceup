# Start Immich and the FaceUP dashboard on Windows.
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not (Test-Path ".env")) {
  Write-Error "Missing .env. Run .\scripts\install-deps.ps1 first."
  exit 1
}
if (-not (Test-Path "dashboard\node_modules")) {
  Write-Error "Dashboard packages are missing. Run .\scripts\install-deps.ps1 first."
  exit 1
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error "Docker is not installed. Run .\scripts\install-deps.ps1 for the setup check."
  exit 1
}

docker compose up -d
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

try {
  $response = Invoke-WebRequest -Uri "http://127.0.0.1:3000/" -UseBasicParsing -TimeoutSec 3
  if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
    Write-Host "FaceUP is already running at http://localhost:3000"
    Write-Host "Immich is at http://localhost:2283"
    exit 0
  }
} catch {
  # The dashboard is not running yet.
}

Write-Host "FaceUP: http://localhost:3000"
Write-Host "Immich: http://localhost:2283"
Set-Location dashboard
npm run dev -- --port 3000
