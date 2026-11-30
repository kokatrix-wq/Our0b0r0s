#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

echo "=============================================================="
echo "        Our0b0r0s v1.0.0 - Installation macOS / Linux         "
echo "=============================================================="
echo "Dossier du projet : $PROJECT_ROOT"
echo ""

# 1. Verification de Node.js (>= 18) et npm
echo "[1/5] Verification de Node.js (>= 18) et npm..."
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "  [!] Node.js (>= 18) et npm sont requis mais introuvables."
  echo "  -> Sur macOS (Homebrew) : brew install node"
  echo "  -> Sur Linux / macOS    : https://nodejs.org/fr"
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "  [!] Version Node.js detectee trop ancienne (v$(node -v)). Node.js >= 18 est requis."
  echo "  -> Mettez a jour Node.js sur https://nodejs.org/fr"
  exit 1
fi

echo "  [OK] Node.js $(node -v) et npm v$(npm -v) detectes."

# 2. Initialiser .env.local si absent
echo "[2/5] Verification de la configuration locale (.env.local & data/)..."
if [ ! -f ".env.local" ]; then
  if [ -f ".env.example" ]; then
    cp ".env.example" ".env.local"
    echo "  [OK] Fichier .env.local cree depuis .env.example."
  else
    touch ".env.local"
    echo "  [OK] Fichier .env.local vide cree."
  fi
else
  echo "  [OK] Fichier .env.local existant conserve."
fi

# 3. Creer le dossier data/
mkdir -p data
echo "  [OK] Dossier data/ pret."

# 4. Installer les dependances et compiler le build de production
echo "[3/5] Installation des dependances (npm install)..."
npm install

echo "[4/5] Compilation du build de production Next.js (npm run build)..."
npm run build

# 5. Rendre les scripts start.sh et stop.sh executables
echo "[5/5] Activation des permissions d'execution..."
chmod +x scripts/install.sh scripts/start.sh scripts/stop.sh

echo ""
echo "=============================================================="
echo "  INSTALLATION TERMINEE AVEC SUCCES !                         "
echo "  - Demarrer : ./scripts/start.sh                             "
echo "  - Arreter  : ./scripts/stop.sh                              "
echo "  - Adresse  : http://localhost:3001                          "
echo "=============================================================="
