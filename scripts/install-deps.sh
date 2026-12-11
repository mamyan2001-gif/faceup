#!/usr/bin/env bash
# Install FaceUP dependencies on macOS or Linux.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

fail() {
  echo "error: $*" >&2
  exit 1
}

case "$(uname -s)" in
  Darwin)
    node_hint="Install Node.js 20 or newer from https://nodejs.org or with: brew install node"
    python_hint="Install Python 3.9 or newer from https://www.python.org or with: brew install python"
    docker_hint="Install Docker Desktop from https://www.docker.com/products/docker-desktop/"
    ;;
  Linux)
    node_hint="Install Node.js 20 or newer from https://nodejs.org"
    python_hint="Install Python 3.9 or newer, for example: sudo apt install python3 python3-venv python3-pip"
    docker_hint="Install Docker Engine and Compose: https://docs.docker.com/engine/install/"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    fail "On Windows run scripts\\install-deps.ps1"
    ;;
  *)
    fail "Unsupported system $(uname -s). On Windows run scripts\\install-deps.ps1"
    ;;
esac

command -v node >/dev/null 2>&1 || fail "Node.js is not installed. $node_hint"
command -v npm >/dev/null 2>&1 || fail "npm is not installed. $node_hint"
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
[[ "$node_major" -ge 20 ]] || fail "Node.js 20 or newer is required (found $(node -v)). $node_hint"

if command -v python3 >/dev/null 2>&1; then
  PYTHON="python3"
elif command -v python >/dev/null 2>&1; then
  PYTHON="python"
else
  fail "Python is not installed. $python_hint"
fi
"$PYTHON" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)' \
  || fail "Python 3.9 or newer is required. $python_hint"

command -v docker >/dev/null 2>&1 || fail "Docker is not installed. $docker_hint"
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is not available. $docker_hint"

if [[ ! -f .env ]]; then
  [[ -f .env.example ]] || fail "Missing .env.example"
  "$PYTHON" - <<'PY'
import secrets
from pathlib import Path
text = Path(".env.example").read_text()
text = text.replace("change-this-db-password", secrets.token_hex(12))
text = text.replace("change-this-redis-password", secrets.token_hex(12))
Path(".env").write_text(text)
PY
  echo "Created .env with local database passwords."
else
  echo ".env already exists."
fi

echo "Installing dashboard packages..."
(cd dashboard && npm install)

echo "Installing Python packages for organize.py..."
if "$PYTHON" -m venv .venv; then
  # shellcheck disable=SC1091
  source .venv/bin/activate
  python -m pip install --upgrade pip
  if ! python -m pip install -r requirements.txt; then
    echo "Python packages for organize.py did not install. FaceUP can still run."
  fi
else
  echo "Could not create .venv. FaceUP can still run. organize.py needs that environment."
fi

echo "Dependencies are ready. Start the app with ./scripts/run.sh"
