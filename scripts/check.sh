#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/backend"
go test ./...
go vet ./...
cd "$ROOT/frontend"
if [ ! -d node_modules ]; then npm ci; fi
npm run build
