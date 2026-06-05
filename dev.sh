#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

GREEN='\033[0;32m'; CYAN='\033[0;36m'; NC='\033[0m'
ok()  { echo -e "${GREEN}[OK]${NC} $*"; }
hi()  { echo -e "${CYAN}$*${NC}"; }

echo
hi " =========================================="
hi "  EtherStud4Kids  |  Dev (Hot Reload)"
hi " =========================================="
echo

[ -f .env ] || { echo "[ERR] .env not found. Run ./install.sh first."; exit 1; }
docker info &>/dev/null || { echo "[ERR] Docker is not running."; exit 1; }

echo "[..] Building backend image (for --reload)..."
docker compose -f docker-compose.dev.yml build backend
ok "Build done"

echo
hi "  Frontend HMR: http://localhost:5173"
hi "  API:          http://localhost:8000"
hi "  Ctrl+C to stop"
echo

exec docker compose -f docker-compose.dev.yml up
