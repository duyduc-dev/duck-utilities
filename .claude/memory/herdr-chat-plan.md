---
name: herdr-chat-plan
description: Plan (2026-12-16) to answer the Duck chat with Claude in Docker on a server through Herdr, behind a backend database feature flag
metadata:
  type: project
---

Goal: a chat message in DuckUtils can be answered by Claude running in Docker on a server, controlled through Herdr (`herdr --machine <label>`). FCC (free-claude-code, :8082) stays the default chat provider and the fallback. The user's own dev agents use plain `claude` on their account, not `fcc-claude`.

The on/off switch is a feature flag stored in the backend database. It is not an env variable. The user can change it in the database or on an admin page, and the backend, frontend and Python agent all follow it.

Steps, in order:
1. Backend (`backend` agent): table `feature_flags` (key, enabled, description, updated_at, updated_by), Flyway V21 (migrations already run to V20), seed `herdr_chat` off. `GET /api/v1/feature-flags` (logged-in users), `GET /api/v1/internal/feature-flags` (API key), admin `GET /api/v1/admin/feature-flags` and `PUT /api/v1/admin/feature-flags/{key}` with `{"enabled": bool}` and an audit log entry. Short cache, cleared on update. Task sent 2026-12-16; the agent was idle after, result not yet checked.
2. Frontend (`frontend` agent, after 1): admin page with a toggle per flag; the app reads the flags once.
3. Python agent (`py-agent`, after 1): remove the env flag `HERDR_CHAT_ENABLED` from the first attempt (still uncommitted in `duckutils-agent`: config.py, .env.example, reply_service.py, tests/test_herdr_route.py). Keep `HERDR_MACHINE` and the timeout in env. Read `herdr_chat` from the backend internal endpoint with a short cache; backend unreachable means off.
4. Leader: `Dockerfile` and compose file at the repo root (Node, `claude` CLI, `git`, `herdr`, non-root), `claude` login kept in a volume.
5. py-agent: `src/clients/herdr_client.py` runs `herdr --machine ... agent prompt/read`; one Herdr tab and Claude session per conversation; a `blocked` agent's question is shown in the chat; on timeout or error, fall back to FCC.
6. Later: Claude in the container calls the Python agent's API (MCP server for memory, artifacts, chat search, attachments) with a short-lived per-conversation token; browser tools last.

Open questions: reach Herdr in the container by `sshd` + `herdr machine add` or by `docker exec`; is the server Linux with Docker; does the Python agent run on the same host; may a personal account login serve other users' chats (if not, use an API key).

**Why:** the user wants every chat message to go through Herdr to Claude on a server, with the container limiting what Claude can touch, and a flag they can flip without a deploy.
**How to apply:** build step by step, delegate code to the owning agent, leader does the Docker files, review each step, commit to main. See [[plans-in-local-memory]].
