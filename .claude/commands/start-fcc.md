---
description: Open a new Herdr tab and start the free-claude-code server (fcc-server) in it
allowed-tools: Bash(herdr:*), Bash(test:*)
---

Start `fcc-server` (free-claude-code, installed via uv at `~/.local/bin/fcc-server`) in its own Herdr tab.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. If `herdr tab list` already has a tab whose label starts with `fcc server`, tell the user it is already open and stop.
3. `herdr tab create --cwd "$PWD" --label "fcc server :8082" --no-focus` → read the pane id from `.result.root_pane.pane_id`.
4. `herdr pane run <pane-id> "fcc-server"`.
5. `herdr pane wait-output <pane-id> --regex "(?i)(running|listening|started)" --timeout 30000`, then `herdr pane read <pane-id> --source recent-unwrapped --lines 30`.
6. Report the tab id and the server's startup output (including the port). Do not close the tab or stop the server.
