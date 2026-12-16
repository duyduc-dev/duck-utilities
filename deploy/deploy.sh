#!/usr/bin/env bash
# Runs on the server, called by the GitHub workflow: ./deploy.sh <ghcr-user>   (the token comes on stdin)
set -euo pipefail
cd /opt/duckutils

read -r token
echo "$token" | docker login ghcr.io -u "$1" --password-stdin >/dev/null
trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT

# a key added after the first setup: generated once, so an older .env does not stop the deploy
grep -q '^BROWSER_API_KEY=' .env || echo "BROWSER_API_KEY=$(openssl rand -hex 32)" >> .env
grep -q '^HERDR_MCP_SECRET=' .env || echo "HERDR_MCP_SECRET=$(openssl rand -hex 32)" >> .env
grep -q '^OPS_SECRET=' .env || echo "OPS_SECRET=$(openssl rand -hex 32)" >> .env
grep -q '^FCC_ADMIN_PASSWORD=' .env || echo "FCC_ADMIN_PASSWORD=$(openssl rand -hex 24)" >> .env

timeout 300 docker compose pull --quiet
timeout 420 docker compose up -d --remove-orphans --wait --wait-timeout 300
# its script is a mounted file, which `up` does not notice as a change
timeout 60 docker compose restart ops
docker image prune -f >/dev/null
docker compose ps
