#!/usr/bin/env bash
# Local development: API on 8080, Vite with hot reload on 5173.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ ! -x "$ROOT/frontend/node_modules/.bin/vite" ]; then
  echo "Run bash scripts/setup.sh first." >&2
  exit 1
fi
cd "$ROOT/backend"
mkdir -p bin
go build -buildvcs=false -o bin/lab ./cmd/lab
export LAB_ADDR=127.0.0.1:8080
export LAB_DB_PATH="${LAB_DB_PATH:-$ROOT/backend/data/lab.db}"
unset LAB_STATIC_DIR
api_pid=""
web_pid=""
cleanup() {
  if [ -n "$api_pid" ]; then kill "$api_pid" 2>/dev/null || true; fi
  if [ -n "$web_pid" ]; then kill "$web_pid" 2>/dev/null || true; fi
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$ROOT/backend/bin/lab" &
api_pid=$!
cd "$ROOT/frontend"
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort &
web_pid=$!
echo "React: http://127.0.0.1:5173 | Go API: http://127.0.0.1:8080/api/health"
echo "Press Ctrl+C to stop both servers. Restart this script after Go changes."
while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do
  sleep 1
done
echo "A development server stopped. Check the logs above." >&2
exit 1
