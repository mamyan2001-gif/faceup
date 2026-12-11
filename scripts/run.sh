#!/usr/bin/env bash
# Start Immich and the FaceUP dashboard on macOS or Linux.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

[[ -f .env ]] || {
  echo "Missing .env. Run ./scripts/install-deps.sh first." >&2
  exit 1
}
[[ -d dashboard/node_modules ]] || {
  echo "Dashboard packages are missing. Run ./scripts/install-deps.sh first." >&2
  exit 1
}
command -v docker >/dev/null 2>&1 || {
  echo "Docker is not installed. Run ./scripts/install-deps.sh for the setup check." >&2
  exit 1
}

docker compose up -d

if curl -sf -o /dev/null "http://127.0.0.1:3000/"; then
  echo "FaceUP is already running at http://localhost:3000"
  echo "Immich is at http://localhost:2283"
  exit 0
fi

echo "FaceUP: http://localhost:3000"
echo "Immich: http://localhost:2283"
cd dashboard
exec npm run dev -- --port 3000
