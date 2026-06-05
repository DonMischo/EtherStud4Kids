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

# ── Docker ──────────────────────────────────────────────────────────────────

install_docker_linux() {
    info "Installing Docker via official script..."
    curl -fsSL https://get.docker.com | sh
    sudo usermod -aG docker "$USER" 2>/dev/null || true
    warn "You may need to log out and back in for docker group membership to take effect."
    ok "Docker installed"
}

if ! command -v docker &>/dev/null; then
    warn "Docker not found."
    OS="$(uname -s)"
    if [ "$OS" = "Linux" ]; then
        read -rp "  Install Docker now? [Y/n] " ans
        [[ "${ans,,}" =~ ^(n|no)$ ]] && err "Docker required. Install from https://docs.docker.com/get-docker/"
        install_docker_linux
    elif [ "$OS" = "Darwin" ]; then
        if command -v brew &>/dev/null; then
            info "Installing Docker Desktop via Homebrew..."
            brew install --cask docker
            ok "Docker Desktop installed — please start it from Applications, then re-run this script."
            exit 0
        else
            err "Docker not found. Install from https://www.docker.com/products/docker-desktop or install Homebrew first."
        fi
    else
        err "Docker not found. Install from https://docs.docker.com/get-docker/"
    fi
fi
ok "Docker found: $(docker --version)"

# ── Docker daemon ────────────────────────────────────────────────────────────

if ! docker info &>/dev/null; then
    OS="$(uname -s)"
    if [ "$OS" = "Darwin" ]; then
        info "Starting Docker Desktop..."
        open -a Docker 2>/dev/null || true
    else
        info "Starting Docker daemon..."
        sudo systemctl start docker 2>/dev/null || sudo service docker start 2>/dev/null || true
    fi
    info "Waiting for Docker daemon..."
    for i in $(seq 1 30); do
        docker info &>/dev/null && break
        sleep 2
    done
    docker info &>/dev/null || err "Docker daemon did not start. Please start it manually."
fi
ok "Docker daemon running"

# ── Docker Compose ───────────────────────────────────────────────────────────

if ! docker compose version &>/dev/null; then
    warn "docker compose plugin not found."
    OS="$(uname -s)"
    if [ "$OS" = "Linux" ]; then
        info "Installing Docker Compose plugin..."
        sudo apt-get install -y docker-compose-plugin 2>/dev/null || \
        sudo yum install -y docker-compose-plugin 2>/dev/null || \
        (
            COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest | grep '"tag_name"' | cut -d'"' -f4)
            sudo curl -L "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-$(uname -s)-$(uname -m)" \
                -o /usr/local/lib/docker/cli-plugins/docker-compose
            sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
        )
    else
        err "docker compose not available. Update Docker Desktop."
    fi
fi
docker compose version &>/dev/null || err "docker compose still not available after install attempt."
ok "Docker Compose found"

# ── .env setup ───────────────────────────────────────────────────────────────

if [ ! -f .env ]; then
    [ -f .env.example ] || err ".env.example missing. Please re-clone the repository."
    cp .env.example .env
    ok "Created .env from .env.example"
    echo
    warn "IMPORTANT: Edit .env before continuing!"
    echo "  Set DB_PASSWORD and SECRET_KEY."
    echo
    if command -v xdg-open &>/dev/null; then
        xdg-open .env 2>/dev/null || true
    elif command -v open &>/dev/null; then
        open -t .env 2>/dev/null || true
    fi
    read -rp "  Press Enter when .env is ready..."
    echo
else
    ok ".env already exists"
fi

# ── Build ────────────────────────────────────────────────────────────────────

echo
info "Pulling base images..."
docker compose pull --ignore-buildable 2>/dev/null || warn "Some images could not be pulled (build-only). Continuing."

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

info "Waiting for backend..."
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
hi " =========================================="
hi "  Installation complete!"
hi "  Run ./start.sh to launch the application."
hi " =========================================="
echo
