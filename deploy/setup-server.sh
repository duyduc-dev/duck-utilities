#!/usr/bin/env bash
# One-time (and safe to re-run) server setup, as root:  GOOGLE_CLIENT_ID=... bash setup-server.sh
#  1. /opt/duckutils owned by the deploy user, with a .env of generated secrets (never overwritten)
#  2. the three Caddy sites in /opt/proxy/Caddyfile, once their DNS records exist
set -euo pipefail

APP_DIR=/opt/duckutils
CADDYFILE=/opt/proxy/Caddyfile
DOMAINS=(duckutils.wcvmjs.com duckutils-api.wcvmjs.com duckutils-fcc.wcvmjs.com)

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
duckutils.wcvmjs.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}

duckutils-api.wcvmjs.com {
	request_body {
		max_size 60MB
	}
	# flush_interval -1: the chat reply streams (SSE), it must not be buffered
	reverse_proxy 127.0.0.1:8180 {
		flush_interval -1
	}
}

duckutils-fcc.wcvmjs.com {
	reverse_proxy 127.0.0.1:8182 {
		flush_interval -1
	}
}
# <<< duckutils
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
