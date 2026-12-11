#!/usr/bin/env bash
# Runs on the server, called by the GitHub workflow: ./deploy.sh <ghcr-user>   (the token comes on stdin)
set -euo pipefail
cd /opt/duckutils

read -r token
echo "$token" | docker login ghcr.io -u "$1" --password-stdin >/dev/null
trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT

timeout 300 docker compose pull --quiet
timeout 420 docker compose up -d --remove-orphans --wait --wait-timeout 300
docker image prune -f >/dev/null
docker compose ps
