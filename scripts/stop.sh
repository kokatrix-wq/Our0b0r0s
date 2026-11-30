#!/usr/bin/env bash

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

PORT=3001

echo "Arret du serveur Our0b0r0s sur le port $PORT..."
if command -v lsof >/dev/null 2>&1; then
  PIDS="$(lsof -ti:"$PORT" 2>/dev/null || true)"
  if [ -n "$PIDS" ]; then
    lsof -ti:"$PORT" | xargs kill -9 2>/dev/null || true
    echo "Our0b0r0s arrete proprement (port $PORT libere)."
  else
    echo "Aucun processus actif sur le port $PORT."
  fi
elif command -v fuser >/dev/null 2>&1; then
  fuser -k "${PORT}/tcp" >/dev/null 2>&1 || true
  echo "Port $PORT libere."
else
  echo "Outil lsof/fuser introuvable pour inspecter le port $PORT."
fi
