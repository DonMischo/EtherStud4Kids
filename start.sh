#!/usr/bin/env bash
set -euo pipefail

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

ok()   { echo -e "${GREEN}[OK]${NC} $*"; }
err()  { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }
warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
info() { echo -e "[..] $*"; }
hi()   { echo -e "${CYAN}$*${NC}"; }

echo
hi " =========================================="
hi "  EtherStud4Kids  |  Starting..."
hi " =========================================="
echo

# --- Check Docker running ---
docker info &>/dev/null || err "Docker is not running. Start it first."
ok "Docker running"

# --- Check .env ---
[ -f .env ] || err ".env not found. Run ./install.sh first."
ok ".env found"

# Read frontend port from .env (default 1337)
FRONTEND_PORT=$(grep -m1 '^FRONTEND_PORT=' .env 2>/dev/null | cut -d= -f2)
FRONTEND_PORT="${FRONTEND_PORT:-1337}"

# --- Start all services ---
echo
info "Starting all services..."
docker compose up -d

# --- Wait for DB ---
info "Waiting for database..."
until docker compose exec -T db pg_isready -U etherstud &>/dev/null; do
    sleep 1
done
ok "Database ready"

# --- Wait for backend ---
info "Waiting for backend..."
tries=0
until curl -sf http://localhost:8000/health &>/dev/null; do
    tries=$((tries + 1))
    if [ $tries -gt 30 ]; then
        echo
        err "Backend did not start in time. Check logs:"$'\n'"  docker compose logs backend"
    fi
    sleep 2
done
ok "Backend healthy  →  http://localhost:8000"

# --- Wait for frontend ---
info "Waiting for frontend..."
tries=0
until curl -sf "http://localhost:${FRONTEND_PORT}" &>/dev/null; do
    tries=$((tries + 1))
    if [ $tries -gt 30 ]; then
        echo
        err "Frontend did not start in time. Check logs:"$'\n'"  docker compose logs frontend"
    fi
    sleep 2
done
ok "Frontend ready   →  http://localhost:${FRONTEND_PORT}"

# --- LAN IP hint ---
echo
LAN_IP=""
if command -v ip &>/dev/null; then
    LAN_IP=$(ip route get 1.1.1.1 2>/dev/null | awk '/src/{print $7; exit}')
elif command -v ipconfig &>/dev/null; then
    LAN_IP="<your LAN IP>"
fi

# --- Status ---
echo
docker compose ps
echo
hi " =========================================="
hi "  All services running!"
hi ""
hi "  App:      http://localhost:${FRONTEND_PORT}"
[ -n "$LAN_IP" ] && hi "  LAN:      http://${LAN_IP}:${FRONTEND_PORT}"
hi "  API:      http://localhost:8000"
hi "  API docs: http://localhost:8000/docs"
hi " =========================================="
echo
echo "  Logs:  docker compose logs -f"
echo "  Stop:  docker compose down"
echo

# Open browser on macOS; skip silently elsewhere
if command -v open &>/dev/null; then
    open "http://localhost:${FRONTEND_PORT}"
fi
