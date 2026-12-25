#!/usr/bin/env bash
# One-time (and safe to re-run) server setup for a blank Ubuntu server, as root:
#   DEPLOY_PUBKEY="ssh-ed25519 AAAA... ci" GOOGLE_CLIENT_ID=... bash setup-server.sh
#  1. Docker, 2 GB of swap, and firewall ports 80/443 (the SSH port is left as it is)
#  2. the `deploy` user (in the docker group), with DEPLOY_PUBKEY allowed to log in
#  3. /opt/duckutils owned by the deploy user, with a .env of generated secrets (never overwritten)
#  4. a Caddy container in /opt/proxy, with the three DuckUtils sites once their DNS records exist
set -euo pipefail

APP_DIR=/opt/duckutils
PROXY_DIR=/opt/proxy
CADDYFILE=$PROXY_DIR/Caddyfile
DOMAINS=(duckai.asia api.duckai.asia fcc.duckai.asia)

if ! command -v docker >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 curl openssl
  systemctl enable --now docker
fi

if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "created a 2 GB swap file"
fi

if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

if ! id deploy >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash deploy
fi
usermod -aG docker deploy
if [ -n "${DEPLOY_PUBKEY:-}" ]; then
  install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
  touch /home/deploy/.ssh/authorized_keys
  grep -qxF "$DEPLOY_PUBKEY" /home/deploy/.ssh/authorized_keys || echo "$DEPLOY_PUBKEY" >> /home/deploy/.ssh/authorized_keys
  chown deploy:deploy /home/deploy/.ssh/authorized_keys
  chmod 600 /home/deploy/.ssh/authorized_keys
else
  echo "DEPLOY_PUBKEY is not set: add the CI public key to /home/deploy/.ssh/authorized_keys yourself"
fi

# the reverse proxy: host network, so it reaches the services on 127.0.0.1
if [ ! -s "$CADDYFILE" ]; then
  install -d -m 755 "$PROXY_DIR"
  # Caddy does not start on an empty file, so begin with a valid one; the sites are appended below
  cat > "$CADDYFILE" <<'EOF'
:80 {
	respond "DuckAI" 200
}
EOF
  cat > "$PROXY_DIR/docker-compose.yml" <<'EOF'
services:
  caddy:
    image: caddy:2-alpine
    container_name: proxy-caddy
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data
      - caddy_config:/config
volumes:
  caddy_data:
  caddy_config:
EOF
  (cd "$PROXY_DIR" && docker compose up -d && docker compose restart caddy)
fi

install -d -o deploy -g deploy -m 750 "$APP_DIR"

if [ ! -f "$APP_DIR/.env" ]; then
  umask 077
  cat > "$APP_DIR/.env" <<EOF
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -base64 32)
INTERNAL_API_KEY=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_')
FCC_PROXY_TOKEN=$(openssl rand -hex 32)
BROWSER_API_KEY=$(openssl rand -hex 32)
HERDR_MCP_SECRET=$(openssl rand -hex 32)
OPS_SECRET=$(openssl rand -hex 32)
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}
FREE_CLAUDE_CODE_MODEL=openai/gpt-6.1-terra
EOF
  chown deploy:deploy "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
  echo "created $APP_DIR/.env (secrets generated here, not shown)"
else
  echo "$APP_DIR/.env already exists, left as is"
fi

if grep -q '>>> duckutils' "$CADDYFILE"; then
  echo "Caddy sites already present"
  exit 0
fi

missing=()
for d in "${DOMAINS[@]}"; do
  [ -n "$(getent ahostsv4 "$d" | head -1)" ] || missing+=("$d")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "DNS not ready for: ${missing[*]}"
  echo "Point their A records at this server, then run this script again to add the Caddy sites."
  exit 0
fi

cp "$CADDYFILE" "$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
# append in place: the file is bind-mounted into the caddy container, so keep its inode
cat >> "$CADDYFILE" <<'EOF'

# >>> duckutils (managed by deploy/setup-server.sh)
duckai.asia {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}

api.duckai.asia {
	request_body {
		max_size 60MB
	}
	# flush_interval -1: the chat reply streams (SSE), it must not be buffered
	reverse_proxy 127.0.0.1:8180 {
		flush_interval -1
	}
}

fcc.duckai.asia {
	reverse_proxy 127.0.0.1:8182 {
		flush_interval -1
	}
}
# <<< duckutils

# >>> duckutils old domains (managed by deploy/setup-server.sh)
duckutils.wcvmjs.com {
	redir https://duckai.asia{uri} 308
}

duckutils-api.wcvmjs.com {
	redir https://api.duckai.asia{uri} 308
}

duckutils-fcc.wcvmjs.com {
	redir https://fcc.duckai.asia{uri} 308
}
# <<< duckutils old domains
EOF

if docker exec proxy-caddy caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
  docker exec proxy-caddy caddy reload --config /etc/caddy/Caddyfile
  echo "Caddy reloaded with the DuckUtils sites"
else
  echo "Caddyfile did not validate, restoring the backup"
  cp "$(ls -t "$CADDYFILE".bak.* | head -1)" "$CADDYFILE"
  docker exec proxy-caddy caddy validate --config /etc/caddy/Caddyfile
  exit 1
fi
