---
description: Like /open-agents, but each agent runs fcc-claude (Claude Code through the free-claude-code server) instead of claude
allowed-tools: Bash(herdr:*), Bash(code:*), Bash(git rev-parse:*), Bash(test:*)
---

You are the **leader**. Inside Herdr, open one `fcc-claude` agent per part of the repo, each in its own tab with its working directory set there, and open the source in VS Code.

`herdr agent start` can only launch the plain `claude` executable, so these agents are started with `herdr pane run <pane> "fcc-claude"` and then named with `herdr agent rename`.

1. Check `test "${HERDR_ENV:-}" = 1`. If it fails, say you are not inside Herdr and stop.
2. The free-claude-code server must be running on :8082. If `herdr tab list` has no tab whose label starts with `fcc server`, tell the user to run `/start-fcc` first and stop.
3. Rename the current tab to `leader`: `herdr tab rename "$HERDR_TAB_ID" leader`.
4. `ROOT="$(git rev-parse --show-toplevel)"`. Skip any part whose agent name already exists in `herdr agent list`.
5. Create one tab per part with `--no-focus`, each rooted in its folder. Read each tab's root pane id from `.result.root_pane.pane_id`:
   - `herdr tab create --cwd "$ROOT/duckutils-agent" --label fcc-py-agent --no-focus` → pane A
   - `herdr tab create --cwd "$ROOT/duckutils-be" --label fcc-backend --no-focus` → pane B
   - `herdr tab create --cwd "$ROOT/duckutils-fe" --label fcc-frontend --no-focus` → pane C
6. Start and name the agents. For each pane: `herdr pane run <pane> "fcc-claude"`, then `herdr agent wait <pane> --timeout 60000` (the pane id works as a target once Herdr detects the agent), then `herdr agent rename <pane> <name>`:
   - pane A → `fcc-py-agent`
   - pane B → `fcc-backend`
   - pane C → `fcc-frontend`
   If an agent is not detected within the timeout, read the pane (`herdr pane read <pane> --source recent-unwrapped --lines 30`) and report what it shows.
7. Open the source code: `code "$ROOT"`, plus `code "$ROOT/duckutils-agent"`, `code "$ROOT/duckutils-be"`, `code "$ROOT/duckutils-fe"` if the arguments ("$ARGUMENTS") contain `all`; otherwise just the root.
8. Report the pane ids and agent names. Do not prompt the new agents unless the user asks. Later, delegate with `herdr agent prompt <name> "<task>" --wait`.
