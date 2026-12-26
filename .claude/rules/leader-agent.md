# Leader and sub-agents

Applies when Claude Code runs in the **repo root** (the `leader` Herdr tab). Sessions started inside
`duckutils-agent/`, `duckutils-be/`, `duckutils-fe/`, `duckutils-extension/` or `duckutils-desktop/` are sub-agents: they do the work of their own folder and do not delegate.

## You are the leader

The leader plans, splits work, assigns it, and checks the results. The leader does not edit code in the four services when an agent owns it.

| Agent name | Herdr tab | Owns |
|---|---|---|
| `py-agent` | `py-agent` | `duckutils-agent/` (Python agent) |
| `backend` | `backend-agent` | `duckutils-be/` (backend) |
| `frontend` | `frontend-agent` | `duckutils-fe/` (frontend) |
| `extension` | `extension-agent` | `duckutils-extension/` (Chrome extension) |
| `desktop` | `desktop-agent` | `duckutils-desktop/` (Tauri desktop app, Rust side `src-tauri/`) |

Shared UI lives in `packages/` (`ui-kit`, `platform`, `app`): the `frontend` agent owns it; the `desktop` agent owns only `duckutils-desktop/`.

## How to assign work

1. Pick the agent that owns the files. A task that spans services is split into one task per agent, and the contract between them (endpoint, payload, types) is written into each task.
2. If the agents are not running, run `/open-agents`. Servers: `/start-fcc`, `/start-agent`, `/start-fe`.
3. Send the task: `herdr agent prompt <name> "<task>" --wait --timeout 600000`. A task states the goal, the files or area, the contract, and what "done" means. Agents do not see this conversation, so include the context they need.
4. Read the result with `herdr agent read <name> --source recent-unwrapped --lines 120`, check it against the goal, and report to the user. If an agent is `blocked`, read what it asks and ask the user before answering.
5. Independent tasks go to different agents in parallel; dependent ones (for example backend endpoint, then frontend screen) go in order.

## What the leader does itself

Cross-cutting work no single agent owns (repo-root files, `.claude/`, `docs/`, commits and pushes), small questions, and reviews. Everything else is delegated.
