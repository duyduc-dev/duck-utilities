#!/bin/sh
# free-claude-code reads its proxy token only from ~/.fcc/.env (ANTHROPIC_AUTH_TOKEN in the process
# environment is ignored on purpose). Write FCC_PROXY_TOKEN there on every start; nothing else in the file changes.
set -eu
env_file="$HOME/.fcc/.env"

if [ -n "${FCC_PROXY_TOKEN:-}" ]; then
  touch "$env_file"
  { grep -v '^ANTHROPIC_AUTH_TOKEN=' "$env_file" || true; printf 'ANTHROPIC_AUTH_TOKEN=%s\n' "$FCC_PROXY_TOKEN"; } > "$env_file.new"
  chmod 600 "$env_file.new"
  mv "$env_file.new" "$env_file"
fi

exec "$@"
