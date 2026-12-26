---
description: From the leader agent (inside Herdr), open agent/backend/frontend/extension Claude agents in tabs and VS Code at each folder
allowed-tools: Bash(herdr:*), Bash(code:*), Bash(git rev-parse:*), Bash(test:*)
---

You are the **leader**. Inside Herdr, open one Claude agent per part of the repo, each in its own tab with its working directory set there, and open the source in VS Code.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. Rename the current tab to `leader`: `herdr tab rename "$HERDR_TAB_ID" leader`.
3. `ROOT="$(git rev-parse --show-toplevel)"`. Skip any part whose agent name already exists in `herdr agent list`.
4. Create one tab per part with `--no-focus`, each rooted in its folder. Read each tab's root pane id from `.result.root_pane.pane_id`:
   - `herdr tab create --cwd "$ROOT/duckutils-agent" --label py-agent --no-focus` → pane A
   - `herdr tab create --cwd "$ROOT/duckutils-be" --label backend-agent --no-focus` → pane B
   - `herdr tab create --cwd "$ROOT/duckutils-fe" --label frontend-agent --no-focus` → pane C
   - `herdr tab create --cwd "$ROOT/duckutils-extension" --label extension-agent --no-focus` → pane D
   - `herdr tab create --cwd "$ROOT/duckutils-desktop" --label desktop-agent --no-focus` → pane E
5. Start the agents:
   - `herdr agent start py-agent --kind claude --pane <A>`
   - `herdr agent start backend --kind claude --pane <B>`
   - `herdr agent start frontend --kind claude --pane <C>`
   - `herdr agent start extension --kind claude --pane <D>`
   - `herdr agent start desktop --kind claude --pane <E>`
6. Open the source code: `code "$ROOT"`, plus `code "$ROOT/duckutils-agent"`, `code "$ROOT/duckutils-be"`, `code "$ROOT/duckutils-fe"`, `code "$ROOT/duckutils-extension"`, `code "$ROOT/duckutils-desktop"` if the arguments ("$ARGUMENTS") contain `all`; otherwise just the root.
7. Report the pane ids and agent names. Do not prompt the new agents unless the user asks. Later, delegate with `herdr agent prompt <name> "<task>" --wait`.
