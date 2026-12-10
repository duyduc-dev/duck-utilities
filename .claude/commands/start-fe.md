---
description: Open a new Herdr tab and start the frontend dev server (pnpm dev in duckutils-fe)
allowed-tools: Bash(herdr:*), Bash(test:*), Bash(git rev-parse:*)
---

Start the frontend (`pnpm dev`, Vite) in its own Herdr tab.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. If `herdr tab list` already has a tab whose label starts with `fe server`, tell the user it is already open and stop.
3. `ROOT="$(git rev-parse --show-toplevel)"`, then `herdr tab create --cwd "$ROOT/duckutils-fe" --label "fe server :5173" --no-focus` → read the pane id from `.result.root_pane.pane_id`.
4. `herdr pane run <pane-id> "pnpm dev"`.
5. `herdr pane wait-output <pane-id> --regex "Local:" --timeout 60000`, then `herdr pane read <pane-id> --source recent-unwrapped --lines 30`.
6. Report the tab id and the local URL. Do not close the tab or stop the server.
