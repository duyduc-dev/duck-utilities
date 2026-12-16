---
name: herdr-chat-plan
description: Detailed plan (2026-12-16) to answer the Duck chat with Claude agents in Docker on a server, controlled through Herdr; flags are built and pushed, the route is not built
metadata:
  type: project
---

Goal: when the flag `herdr_chat` is on, a chat message in DuckUtils is answered by a Claude agent running in Docker on a server, controlled through Herdr. FCC (free-claude-code, :8082) stays the default chat provider and the fallback. The dev agents use plain `claude` on the user's account.

Status 2026-12-16: the database feature flags are built and pushed (commits 685589c, 262f8fc, 9b85a3e). The flag `herdr_chat` exists, is off, and `reply_service.answer_with_tools` only logs "herdr chat route requested, not built yet" when it is on. Nothing else of the route exists. Flag details: [[feature-flag-plan]].

## How it fits the code (checked)
- Hook point: `duckutils-agent/src/services/chat/reply_service.py`, `answer_with_tools(...)`, first lines. It returns the final text; text reaches the client as `EventType.TOKEN` events through `config`. Other events there: `TOOL_CALL`, `TOOL_RESULT`, `QUESTION` (used by `ask_user`), `STEP_*`.
- The backend needs no change for v1: it gets the final text like any other reply.
- Herdr CLI facts: `herdr [--machine <label>] agent prompt <name> "<text>" --wait [--until idle|done|blocked] --timeout <ms>`; a blocked agent rejects a prompt (`agent_blocked`); a prompt that never starts working returns `agent_prompt_stalled`; `agent read <name> --source recent-unwrapped --lines N`; `agent send-keys <name> esc`; `tab create --cwd --label --no-focus`, `agent start <name> --kind claude --pane <id>`, `tab close <id>`; `herdr machine add <ssh-target> --label <label>`.
- Leaving `HERDR_MACHINE` empty means the local Herdr. So the whole route can be built and tried on this machine first, then pointed at the server.

## Design
- One agent per conversation: name `duck-<first 8 chars of the conversation id>`, own tab, own working folder `/work/<conversation id>`. Claude's session stays alive in the pane, so it keeps its context between messages.
- Created on the first message (`tab create`, then `agent start`), reused after, closed by a cleanup after 30 minutes idle. A cap on running agents (`HERDR_MAX_AGENTS`, start with 5); over the cap, the chat falls back to FCC.
- Getting the answer: scraping the terminal is fragile, so the prompt sent to Claude is wrapped: the message plus "write your final answer as markdown to `/work/replies/<turn id>.md`". When the agent is idle or done, the Python agent reads that file. Fallback if the file is missing: `agent read --source recent-unwrapped`, cut after the echoed prompt.
- The file is read through a shared bind mount (the agent host and the container share `/work`). If the Python agent is not on the same host, read it with `ssh ... cat`.
- No token streaming in v1. While Claude works, emit `TOOL_CALL` (tool `claude_agent`) at the start and `TOOL_RESULT` at the end, then one `TOKEN` with the whole answer.
- The Claude in the container runs with its permission prompts off (`--dangerously-skip-permissions`), because the container is the sandbox. That removes most `blocked` states. If an agent still ends `blocked` (for example Claude asks a question), emit a `QUESTION` event with the screen text, and send the user's next message as the answer.
- Cancel: when the user cancels the run, `agent send-keys duck-<id> esc` to that one agent only.
- Timeout (`HERDR_CHAT_TIMEOUT_SECONDS`, 600): do not fall back to FCC, because the agent may have done work. Tell the user it is still working; the next message continues it.
- Fall back to FCC only when Herdr could not start or reach the agent: machine down, `agent_prompt_stalled`, cap reached, Herdr error before any work.
- Busy agent: a second message while it works is rejected with a short message, not queued.
- The Herdr client runs `herdr` with `asyncio.create_subprocess_exec` and a list of arguments, never a shell string; the agent name is built by us from the conversation id, the user's text goes in one argument. Output is cut to a fixed size.

## What the route does not do in v1
- Text only. No attachments, images, artifacts, memory, browser tools or model picker; the answer comes from Claude in the container, not from the chat's tools. Attachments are a later step: copy them into `/work/<conversation id>/attachments`.
- The frontend does not change; it could use `isHerdrToolEnabled()` to show a note, but nothing needs it yet.

## Steps, in order
1. Herdr client (py-agent): `src/clients/herdr_client.py` with `ensure_agent`, `send`, `read_reply`, `interrupt`, `close`. Unit tests with a fake subprocess. Settings: `HERDR_MACHINE` (empty = local), `HERDR_CHAT_TIMEOUT_SECONDS`, `HERDR_MAX_AGENTS`, `HERDR_WORK_DIR`.
2. Route (py-agent): `HerdrChatService` in `src/services/chat/`, called from `answer_with_tools` when the flag is on; events, cancel, fallback, cleanup of idle agents. Tests: new conversation, second message, blocked, timeout, cap, Herdr down.
3. Try it locally with the local Herdr and a real Claude pane, flag on in the dev database.
4. Docker (leader): `deploy/claude-agents/Dockerfile` and compose file: Node, the `claude` CLI, `git`, `herdr`, a non-root user (uid 10001), volumes `claude_home` (the login) and `work`; no host secrets, memory and CPU limits, restart unless stopped. Log in once with `docker exec -it`. Reach Herdr by `sshd` + `herdr machine add`, or by `docker exec`; test both, pick one.
5. Point `HERDR_MACHINE` at the container and repeat step 3.
6. Later: a user allow-list or admin-only setting for the route; attachments; Claude calls back into the Python agent's API (MCP server for memory, artifacts, chat search, with a short-lived per-conversation token); token streaming by polling `agent read`.

## Open decisions
- Who may use the route in v1: everyone with the flag on, or only admins. Recommended: admins only first.
- Are the Python agent and the container on the same host (shared `/work`), or not.
- Is the server Linux with Docker.
- Anthropic's terms: may a personal account login answer other users' chats. If not, the container uses an API key instead; nothing else changes.

## Risks
- Reading the answer from a file depends on Claude following the instruction; the screen scrape is the fallback.
- Claude's usage limits are shared with the user's own work.
- A Herdr version difference between the agent host and the server can break `--machine`; keep both updated.
- Containers left running: the idle cleanup and the cap are required, not optional.

**Why:** the user wants every chat message to go through Herdr to Claude on a server, with the container limiting what Claude can touch, and a database flag they can flip without a deploy.
**How to apply:** build step by step, delegate code to the owning agent, leader does the Docker files, review each step, commit to main. Plans stay in this folder, not in /tmp: [[plans-in-local-memory]].

## Update 2026-12-16: the Claude agent gets every tool of the chat (parity)
The user wants the Claude agent to do everything the normal model can do (web search, fetch and screenshot pages, images, files, artifacts, memory, chat search, ask_user, experts, browser tools, PDF translation, calculator, time). This replaces "What the route does not do in v1" and moves old step 6 forward.
- Bridge: the Python agent serves its chat tools to Claude Code as an MCP server (streamable HTTP, mounted in the FastAPI app, `HERDR_MCP_URL` setting). Claude is started with `--mcp-config <work dir>/.mcp.json` and `--allowedTools mcp__duck` so the chat's tools need no permission prompt.
- Same tools, same code: the per-run tool building now inside `answer_with_tools` is moved into one reusable builder used by both paths (the normal loop and the MCP bridge). No copy of any tool.
- Auth: Claude Code reads MCP config only at session start, so the token must not change per turn. Token = HMAC(conversation id, server secret), stable for the life of the session. A call maps to the conversation's ACTIVE run (its emit, step id, artifacts, memory, browser session); a call with no active run is refused.
- Events: each MCP call emits TOOL_CALL and TOOL_RESULT on the active run's stream, so the frontend shows tool use as today. Files, artifacts and browser requests reach the frontend through the same emit.
- ask_user: the tool returns "the question is shown to the user; their answer comes in the next message" and Claude ends its turn.
- The system prompt for Claude now includes the tool rules of the tools it has, with the MCP names (`mcp__duck__<tool>`); this supersedes "empty tool list" in the system prompt task.
- Claude Code's own built-in tools: keep Read and Write for the work folder (the reply file); no Bash on the server container unless wanted.
- Order: (1) extract the tool builder, no behavior change; (2) MCP bridge, token, events, Claude start options, prompt with tool rules; (3) real test per tool on the local Herdr; (4) Docker: the container reaches the agent's URL.

## Update 2026-12-16: nobody can click on the server (Docker step)
- The trust-folder prompt: the client auto-answers it (task queued for py-agent); the image also carries a `~/.claude.json` with the work root trusted and `hasCompletedOnboarding` set (unverified that a trusted parent covers its subfolders, so the auto-answer stays).
- Permission prompts: start Claude in the container with `--dangerously-skip-permissions` (a setting, not on by default locally); use a non-root user because Claude Code may refuse the flag as root; test it.
- Any other blocked screen stays a QUESTION in the chat; the user's next message is typed into the terminal.
- Login: log in once with `docker exec -it`, kept in the `claude_home` volume. An expired login shows a login screen nobody can answer: detect it (screen text) and fall back to the default model with a visible note "the Claude agent needs a login", and log an error.

### Status 2026-12-16 (py-agent)
- Done and tried for real (haiku): trust prompt of a new folder accepted with keys `down`, `enter`; tool builder extracted (`services/chat/chat_tools.py`); MCP bridge (`services/chat/herdr_mcp_server.py`, mounted at `/mcp`, token `<conversation id>.<HMAC>`); `CLAUDE.md` + `.mcp.json` written in the work folder each message.
- Claude starts with `--strict-mcp-config --mcp-config <work dir>/.mcp.json --allowedTools mcp__duck`.
- Needs: setting `HERDR_MCP_SECRET` (required), `HERDR_MCP_URL` (default http://localhost:8002/mcp).
- Left: Docker (container must reach the agent URL), real test of the tools that need the backend or the browser (artifacts, browser_*).

## Update 2026-12-16: Claude names the conversation
The backend titled a Claude conversation with the start of the first message when the title call to the small FCC model timed out (30 s). Decision (option 2): Claude writes the title itself in the same turn, no extra call.
- Agent: on the FIRST turn of a conversation (one user turn), CLAUDE.md tells Claude to also write a short title (at most 60 characters, the user's language, one line, no quotes, no trailing dot) to `<work dir>/title.txt`. After the answer, the route reads and cleans the file and emits a new SSE event `title` with field `title`. Missing or empty file: no event.
- Backend: parses the `title` event; for a `claude/` model it does NOT call the small-model title endpoint before the reply, it sets the first-message title as a temporary title, then renames when the `title` event arrives (only if the title is still the temporary one, so a user's own rename is never overwritten) and sends the existing TITLE sink event to the frontend. If the reply ends without a `title` event, it calls the old title endpoint once as a best effort. Normal models keep today's flow.

## Update 2026-12-16: server setup decision (the user chose: same server, same as on the dev machine)
The user answered "keep it like on my device, still using the same server". So: no separate machine, no separate container. Claude Code and Herdr are installed in the agent's own image (`duckutils-agent/Dockerfile`); a Herdr server runs inside the agent container; the route uses the local Herdr (`HERDR_MACHINE` empty), the work folder, transcripts and the MCP URL (`http://127.0.0.1:8002/mcp`) are all local to the container. No SSH, no remote files.
Known risks, told to the user:
- RAM: the server has about 1.9 GB shared with another project and the compose limits already add up to about 2.6 GB; a Claude agent needs about 300 to 600 MB. Defaults on the server: `HERDR_MAX_AGENTS=1`, `HERDR_IDLE_MINUTES=10`, Node heap capped, the agent container limit raised. Watch swap; if it swaps heavily, move to a bigger machine (then switch to `HERDR_MACHINE` over SSH, which needs remote file handling, not built).
- Secrets: Claude's Bash runs in the same container as the agent, whose environment holds the database, backend and FCC keys. Claude must run under a different user than the agent process (the agent's `/proc/<pid>/environ` is readable by the same user), with a scrubbed environment, and share only the work folder by group permissions.
- The route's Herdr, Claude version: pin Herdr 0.9.3 and Claude Code 2.1.348 (the versions tested on the dev machine).
- Login: one time, `docker exec -it duckutils-agent` as the Claude user, kept in a volume.
