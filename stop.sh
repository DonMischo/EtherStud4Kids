#!/usr/bin/env bash
set -euo pipefail

GREEN='\033[0;32m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

ok()  { echo -e "${GREEN}[OK]${NC} $*"; }
err() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }
hi()  { echo -e "${CYAN}$*${NC}"; }

echo
hi " =========================================="
hi "  EtherStud4Kids  |  Stop"
hi " =========================================="
echo

docker compose down
ok "All containers stopped."
echo
