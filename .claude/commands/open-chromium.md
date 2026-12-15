---
description: Open Chromium (Playwright build) with the DuckUtils extension loaded from duckutils-extension/dist, to test it
allowed-tools: Bash(herdr:*), Bash(test:*), Bash(git rev-parse:*), Bash(ls:*)
---

Open a Chromium window with the extension loaded unpacked, in its own Herdr tab. Branded Google Chrome 137+ ignores `--load-extension`, so use the Playwright Chromium build (`~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`). The window shows on WSLg (`DISPLAY=:0`). The profile lives in `~/.cache/duckutils-ext-profile`, so sign-ins persist between runs.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. If `herdr tab list` already has a tab whose label starts with `chromium ext`, tell the user it is already open and stop.
3. `ROOT="$(git rev-parse --show-toplevel)"`. If `$ROOT/duckutils-extension/dist/manifest.json` is missing, tell the user to run `/start-extension` first (the dev server writes `dist`) and stop. If no `extension :` tab exists in `herdr tab list`, warn that the extension will not hot-reload.
4. Find the newest Chromium: `CHROME="$(ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome | sort -V | tail -1)"`. If none, tell the user to run `uv run playwright install chromium` in `duckutils-browser/` and stop.
5. `herdr tab create --cwd "$ROOT" --label "chromium ext" --no-focus` → read the pane id from `.result.root_pane.pane_id`.
6. `herdr pane run <pane-id> "$CHROME --user-data-dir=$HOME/.cache/duckutils-ext-profile --load-extension=$ROOT/duckutils-extension/dist --no-first-run --no-default-browser-check http://localhost:5173"` (spell the paths out; the pane shell does not share variables).
7. `herdr pane wait-output <pane-id> --regex "DevTools listening|ERROR" --timeout 30000`, then `herdr pane read <pane-id> --source recent-unwrapped --lines 30`.
8. Report the tab id, the Chromium path used, and that the extension's side panel opens from its toolbar icon (puzzle menu, then pin DuckUtils). The frontend must be running (`/start-fe`) for the start page to load. Do not close the tab or stop the browser.
