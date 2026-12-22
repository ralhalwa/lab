#!/usr/bin/env bash
# Build and run the full React + Go + SQLite application on one origin.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/frontend"
if [ ! -d node_modules ]; then
  npm ci
fi
npm run build
cd "$ROOT/backend"
mkdir -p bin
go build -buildvcs=false -o bin/lab ./cmd/lab
export LAB_STATIC_DIR="$ROOT/frontend/dist"
export LAB_DB_PATH="${LAB_DB_PATH:-$ROOT/backend/data/lab.db}"
export LAB_ADDR="${LAB_ADDR:-127.0.0.1:8080}"
exec "$ROOT/backend/bin/lab"
