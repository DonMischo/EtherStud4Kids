#!/usr/bin/env bash
set -euo pipefail

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

ok()   { echo -e "${GREEN}[OK]${NC} $*"; }
err()  { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }
warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
info() { echo -e "[..] $*"; }

echo
echo " =========================================="
echo "  EtherStud4Kids  |  Install"
echo " =========================================="
echo

# --- Check Docker ---
command -v docker &>/dev/null || err "Docker not found. Install from https://docs.docker.com/get-docker/"
ok "Docker found: $(docker --version)"

# --- Check Docker running ---
docker info &>/dev/null || err "Docker daemon is not running. Start it first."
ok "Docker daemon running"

# --- Check docker compose ---
docker compose version &>/dev/null || err "'docker compose' not available. Update Docker Desktop or install the Compose plugin."
ok "Docker Compose found"

# --- .env setup ---
if [ ! -f .env ]; then
    [ -f .env.example ] || err ".env.example missing. Please re-clone the repository."
    cp .env.example .env
    ok "Created .env from .env.example"
    echo
    warn "IMPORTANT: Edit .env before continuing!"
    echo "  Set DB_PASSWORD, SECRET_KEY, VITE_API_URL, VITE_WS_URL"
    echo "  to your local IP or domain name."
    echo
    # Open editor
    if command -v xdg-open &>/dev/null; then
        xdg-open .env 2>/dev/null || true
    elif command -v open &>/dev/null; then
        open -t .env 2>/dev/null || true
    else
        echo "  Please edit .env manually, then press Enter to continue."
    fi
    read -rp "  Press Enter when .env is ready..."
    echo
else
    ok ".env already exists"
fi

# --- Pull base images ---
echo
info "Pulling base images..."
docker compose pull --ignore-buildable || warn "Some images could not be pulled (may be build-only). Continuing."

# --- Build ---
echo
info "Building application images..."
docker compose build --no-cache
ok "Build complete"

# --- Start DB and init ---
echo
info "Starting database for initial setup..."
docker compose up -d db

info "Waiting for database..."
until docker compose exec -T db pg_isready -U etherstud &>/dev/null; do
    sleep 1
done
ok "Database ready"

info "Starting backend to initialise schema..."
docker compose up -d backend

info "Waiting for backend health check..."
tries=0
until curl -sf http://localhost:8000/health &>/dev/null; do
    tries=$((tries + 1))
    [ $tries -gt 30 ] && err "Backend did not start. Run: docker compose logs backend"
    sleep 2
done
ok "Backend healthy — schema initialised"

docker compose down
ok "Services stopped after init"

echo
echo " =========================================="
echo "  Installation complete!"
echo "  Run ./start.sh to launch the application."
echo " =========================================="
echo
