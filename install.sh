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
hi "  EtherStud4Kids  |  Install"
hi " =========================================="
echo

OS="$(uname -s)"

# ── Install Docker (Debian) ───────────────────────────────────────────────────

install_docker_debian() {
    info "Installing Docker CE via official apt repository..."
    sudo apt-get update -qq
    sudo apt-get install -y -qq ca-certificates curl gnupg lsb-release

    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/debian/gpg \
        | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg

    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/debian \
$(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

    sudo apt-get update -qq
    sudo apt-get install -y -qq \
        docker-ce docker-ce-cli containerd.io \
        docker-buildx-plugin docker-compose-plugin

    sudo systemctl enable docker
    sudo systemctl start docker
    sudo usermod -aG docker "$USER"
    ok "Docker CE + Compose plugin installed"
    warn "You may need to log out and back in (or run 'newgrp docker') for group membership."
}

install_docker_macos() {
    if command -v brew &>/dev/null; then
        info "Installing Docker Desktop via Homebrew..."
        brew install --cask docker
        ok "Docker Desktop installed — open it from Applications, then re-run this script."
    else
        err "Docker not found. Install Homebrew first (https://brew.sh) or Docker Desktop manually (https://www.docker.com/products/docker-desktop)."
    fi
    exit 0
}

if ! command -v docker &>/dev/null; then
    warn "Docker not found."
    if [ "$OS" = "Linux" ]; then
        if command -v apt-get &>/dev/null; then
            read -rp "  Install Docker CE now via apt? [Y/n] " ans
            [[ "${ans,,}" =~ ^(n|no)$ ]] && err "Docker required. Aborting."
            install_docker_debian
        else
            info "Non-Debian Linux detected — trying get.docker.com script..."
            curl -fsSL https://get.docker.com | sh
            sudo usermod -aG docker "$USER" 2>/dev/null || true
            ok "Docker installed"
        fi
    elif [ "$OS" = "Darwin" ]; then
        install_docker_macos
    else
        err "Docker not found. Install from https://docs.docker.com/get-docker/"
    fi
fi
ok "Docker found: $(docker --version)"

# ── Start Docker daemon if needed ─────────────────────────────────────────────

if ! docker info &>/dev/null; then
    info "Docker daemon not running — starting..."
    if [ "$OS" = "Linux" ]; then
        sudo systemctl start docker 2>/dev/null \
            || sudo service docker start 2>/dev/null \
            || err "Could not start Docker. Try: sudo systemctl start docker"
    elif [ "$OS" = "Darwin" ]; then
        open -a Docker 2>/dev/null || true
    fi
    info "Waiting for Docker daemon (up to 60 s)..."
    for i in $(seq 1 30); do
        docker info &>/dev/null && break
        sleep 2
    done
    docker info &>/dev/null || err "Docker daemon did not start. Run: sudo systemctl status docker"
fi
ok "Docker daemon running"

# ── Docker Compose ────────────────────────────────────────────────────────────

if ! docker compose version &>/dev/null; then
    warn "docker compose plugin not found."
    if [ "$OS" = "Linux" ] && command -v apt-get &>/dev/null; then
        info "Installing docker-compose-plugin via apt..."
        sudo apt-get install -y -qq docker-compose-plugin
    else
        err "docker compose not available. On Debian: sudo apt-get install docker-compose-plugin"
    fi
fi
docker compose version &>/dev/null || err "docker compose still not available."
ok "Docker Compose: $(docker compose version --short 2>/dev/null || echo 'found')"

# ── .env setup ────────────────────────────────────────────────────────────────

if [ ! -f .env ]; then
    [ -f .env.example ] || err ".env.example missing. Please re-clone the repository."
    cp .env.example .env
    ok "Created .env from .env.example"
    echo
    warn "IMPORTANT: Edit .env before continuing!"
    echo "  Set DB_PASSWORD and SECRET_KEY."
    echo
    if command -v nano &>/dev/null; then
        read -rp "  Open .env in nano now? [Y/n] " ans
        [[ ! "${ans,,}" =~ ^(n|no)$ ]] && nano .env
    elif command -v vim &>/dev/null; then
        read -rp "  Open .env in vim now? [Y/n] " ans
        [[ ! "${ans,,}" =~ ^(n|no)$ ]] && vim .env
    else
        echo "  Edit .env manually, then press Enter to continue."
        read -rp "  Press Enter when .env is ready..."
    fi
    echo
else
    ok ".env already exists"
fi

# ── Build ─────────────────────────────────────────────────────────────────────

echo
info "Pulling base images..."
docker compose pull --ignore-buildable 2>/dev/null \
    || warn "Some images could not be pulled (build-only). Continuing."

echo
info "Building application images..."
docker compose build --no-cache
ok "Build complete"

# ── Schema init ───────────────────────────────────────────────────────────────

echo
info "Starting database for schema initialisation..."
docker compose up -d db

info "Waiting for database..."
until docker compose exec -T db pg_isready -U etherstud &>/dev/null; do sleep 1; done
ok "Database ready"

info "Starting backend to initialise schema..."
docker compose up -d backend

info "Waiting for backend (up to 60 s)..."
tries=0
until curl -sf http://localhost:8000/health &>/dev/null; do
    tries=$((tries + 1))
    [ $tries -gt 30 ] && err "Backend did not start. Check: docker compose logs backend"
    sleep 2
done
ok "Backend healthy — schema initialised"

docker compose down
ok "Services stopped after init"

echo
hi " =========================================="
hi "  Installation complete!"
hi "  Run ./start.sh to launch the application."
hi " =========================================="
echo
