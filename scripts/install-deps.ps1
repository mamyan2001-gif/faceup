# Install FaceUP dependencies on Windows.
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Fail([string]$Message) {
  Write-Error $Message
  exit 1
}

$nodeHint = "Install Node.js 20 or newer from https://nodejs.org or with: winget install OpenJS.NodeJS.LTS"
$pythonHint = "Install Python 3.9 or newer from https://www.python.org or with: winget install Python.Python.3.12"
$dockerHint = "Install Docker Desktop from https://www.docker.com/products/docker-desktop/"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Node.js is not installed. $nodeHint" }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail "npm is not installed. $nodeHint" }
$nodeMajor = [int](node -p "Number(process.versions.node.split('.')[0])")
if ($nodeMajor -lt 20) { Fail "Node.js 20 or newer is required (found $(node -v)). $nodeHint" }

$python = $null
if (Get-Command py -ErrorAction SilentlyContinue) { $python = "py" }
elseif (Get-Command python -ErrorAction SilentlyContinue) { $python = "python" }
else { Fail "Python is not installed. $pythonHint" }
& $python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)"
if ($LASTEXITCODE -ne 0) { Fail "Python 3.9 or newer is required. $pythonHint" }

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail "Docker is not installed. $dockerHint" }
docker compose version *> $null
if ($LASTEXITCODE -ne 0) { Fail "Docker Compose v2 is not available. $dockerHint" }

if (-not (Test-Path ".env")) {
  if (-not (Test-Path ".env.example")) { Fail "Missing .env.example" }
  $db = & $python -c "import secrets; print(secrets.token_hex(12))"
  $redis = & $python -c "import secrets; print(secrets.token_hex(12))"
  $text = Get-Content ".env.example" -Raw
  $text = $text.Replace("change-this-db-password", $db.Trim())
  $text = $text.Replace("change-this-redis-password", $redis.Trim())
  Set-Content -Path ".env" -Value $text -NoNewline
  Write-Host "Created .env with local database passwords."
} else {
  Write-Host ".env already exists."
}

Write-Host "Installing dashboard packages..."
Push-Location dashboard
npm install
if ($LASTEXITCODE -ne 0) { Fail "npm install failed." }
Pop-Location

Write-Host "Installing Python packages for organize.py..."
& $python -m venv .venv
if ($LASTEXITCODE -eq 0) {
  $venvPython = Join-Path $Root ".venv\Scripts\python.exe"
  & $venvPython -m pip install --upgrade pip
  & $venvPython -m pip install -r requirements.txt
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Python packages for organize.py did not install. FaceUP can still run."
  }
} else {
  Write-Host "Could not create .venv. FaceUP can still run. organize.py needs that environment."
}

Write-Host "Dependencies are ready. Start the app with .\scripts\run.ps1"
