---
description: Open a new Herdr tab and start the browser service (uvicorn on :8003 in duckutils-browser)
allowed-tools: Bash(herdr:*), Bash(test:*), Bash(git rev-parse:*)
---

Start the browser service (`uv run uvicorn src.main:app --reload --port 8003`) in its own Herdr tab. The agent calls it for `fetch_url` and for artifact PDFs. Chromium must be installed once: `uv run playwright install chromium` in `duckutils-browser/`. If the user invokes this command with `--headed`, set `BROWSER_HEADLESS=false` for the server process so a visible Chromium window opens; otherwise keep the default headless mode.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. If `herdr tab list` already has a tab whose label starts with `browser server`, tell the user it is already open and stop.
3. `ROOT="$(git rev-parse --show-toplevel)"`, then `herdr tab create --cwd "$ROOT/duckutils-browser" --label "browser server :8003" --no-focus` → read the pane id from `.result.root_pane.pane_id`.
4. `herdr pane run <pane-id> "uv run uvicorn src.main:app --reload --port 8003"` (use `"BROWSER_HEADLESS=false uv run uvicorn src.main:app --reload --port 8003"` when `--headed` was requested).
5. `herdr pane wait-output <pane-id> --match "Application startup complete" --timeout 90000`, then `herdr pane read <pane-id> --source recent-unwrapped --lines 30`.
6. Report the tab id and `http://localhost:8003/health`. Do not close the tab or stop the server.
