#!/usr/bin/env bash
# Run once after cloning or extracting the project.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if ! command -v go >/dev/null || ! go version | grep -q '^go version go'; then
  echo "Go compiler not found. Install Go and put its bin directory on PATH." >&2
  exit 1
fi
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Install Node.js and npm before running setup." >&2
  exit 1
fi
go version
node --version
npm --version
(cd "$ROOT/backend" && go mod download)
(cd "$ROOT/frontend" && npm ci)
echo "Setup complete. Run: bash scripts/dev.sh"
