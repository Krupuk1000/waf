#!/usr/bin/env bash
set -euo pipefail

REMOTE_HOST="${1:-sirs@10.10.114.65}"
REMOTE_DIR="${2:-/home/sirs/waf}"

echo "Syncing /Users/sirs/Desktop/simrs-dev/waf -> ${REMOTE_HOST}:${REMOTE_DIR}"
ssh "${REMOTE_HOST}" "mkdir -p '${REMOTE_DIR}/data'"

rsync -avz --delete \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.env*' \
  --exclude='data/' \
  --exclude='.git' \
  /Users/sirs/Desktop/simrs-dev/waf/ "${REMOTE_HOST}:${REMOTE_DIR}/"

ssh "${REMOTE_HOST}" "
  set -euo pipefail
  if docker ps -q -f 'name=^cyber-threat-map\$' | grep -q .; then
    docker stop cyber-threat-map || true
  fi
  cd '${REMOTE_DIR}' && docker compose build && docker compose up -d --remove-orphans
  docker image prune -f
  sleep 3
  curl -fsS http://127.0.0.1:3010/api/health
"
