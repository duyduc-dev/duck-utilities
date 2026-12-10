---
description: Open a new Herdr tab and start the Python agent server (uvicorn on :8002 in duckutils-agent)
allowed-tools: Bash(herdr:*), Bash(test:*), Bash(git rev-parse:*)
---

Start the Python agent (`uv run uvicorn src.main:app --reload --port 8002`) in its own Herdr tab. It needs the free-claude-code server on :8082 (see `/start-fcc`); warn the user if no `fcc server` tab exists.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. If `herdr tab list` already has a tab whose label starts with `agent server`, tell the user it is already open and stop.
3. `ROOT="$(git rev-parse --show-toplevel)"`, then `herdr tab create --cwd "$ROOT/duckutils-agent" --label "agent server :8002" --no-focus` → read the pane id from `.result.root_pane.pane_id`.
4. `herdr pane run <pane-id> "uv run uvicorn src.main:app --reload --port 8002"`.
5. `herdr pane wait-output <pane-id> --match "Application startup complete" --timeout 90000`, then `herdr pane read <pane-id> --source recent-unwrapped --lines 30`.
6. Report the tab id and `http://localhost:8002/docs`. Do not close the tab or stop the server.
