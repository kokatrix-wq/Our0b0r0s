#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

PORT=3001
APP_URL="http://localhost:$PORT"
LOG_FILE="$PROJECT_ROOT/our0b0r0s.log"

open_browser() {
  local url="$1"
  if [ "$(uname -s)" = "Darwin" ] && command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 || true
  else
    echo "Ouvrez votre navigateur sur : $url"
  fi
}

is_port_active() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1
    return $?
  elif command -v curl >/dev/null 2>&1; then
    curl -fsS "$APP_URL" >/dev/null 2>&1
    return $?
  fi
  return 1
}

# 1. Si le port 3001 est deja actif, ouvrir directement le navigateur
if is_port_active; then
  echo "Our0b0r0s est deja actif sur $APP_URL."
  open_browser "$APP_URL"
  exit 0
fi

# 2. Preparer .env.local, data/, node_modules et le build si necessaire
if [ ! -f ".env.local" ] && [ -f ".env.example" ]; then
  cp ".env.example" ".env.local"
fi

mkdir -p data

if [ ! -d "node_modules" ]; then
  echo "Installation initiale des dependances (npm install)..."
  npm install
fi

if [ ! -f ".next/BUILD_ID" ]; then
  echo "Compilation initiale du build de production (npm run build)..."
  npm run build
fi

# 3. Demarrer le serveur en arriere-plan sur le port 3001
echo "Demarrage de Our0b0r0s sur $APP_URL (journal : $LOG_FILE)..."
nohup npm run start > "$LOG_FILE" 2>&1 &

# 4. Attendre que http://localhost:3001 reponde (max 30 secondes)
ELAPSED=0
while [ "$ELAPSED" -lt 30 ]; do
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS "$APP_URL" >/dev/null 2>&1; then
      break
    fi
  elif is_port_active; then
    break
  fi
  sleep 1
  ELAPSED=$((ELAPSED + 1))
done

echo "Our0b0r0s est disponible sur $APP_URL"
open_browser "$APP_URL"
