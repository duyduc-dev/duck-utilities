# DuckUtils Agent

FastAPI + LangGraph multi-agent service with PostgreSQL memory and free-claude-code integration.

## Architecture

- **Framework**: FastAPI + LangGraph
- **Database**: PostgreSQL (asyncpg) + Redis
- **LLM Providers**: Multi-provider factory (OpenAI, Anthropic, Gemini, Azure, free-claude-code)
- **Package Manager**: uv
- **Python**: 3.14.10

## Quick Start

### 1. Start free-claude-code server

Run [free-claude-code](https://github.com/alishahryar1/free-claude-code) locally. It should be available at `http://localhost:8082` with:
- OpenAI Chat Completions: `POST /v1/chat/completions`
- OpenAI Models: `GET /v1/models`
- Anthropic Messages: `POST /v1/messages`

Configure providers in the Admin UI at `http://localhost:8082/admin`

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your settings
```

Key settings for free-claude-code:
```dotenv
FREE_CLAUDE_CODE_ENABLED=true
FREE_CLAUDE_CODE_BASE_URL=http://localhost:8082
FREE_CLAUDE_CODE_API_KEY=free-claude-code
FREE_CLAUDE_CODE_MODEL=claude-3-5-sonnet-20241022
```

### 3. Install dependencies

```bash
uv sync --dev
```

### 4. Run the agent

```bash
# Development
uv run python src/main.py

# Or with uvicorn
uv run uvicorn src.main:app --reload --port 8002
```

Open `http://localhost:8002/docs` for API documentation.

### 5. Run tests

```bash
# Unit tests
uv run pytest tests/ -v

# Integration tests (requires running free-claude-code server)
uv run pytest tests/ -v -m integration
```

## LLM Provider Factory

The agent uses a multi-provider LLM factory (`src/llm/factory.py`) supporting:

| Provider | Configuration |
|----------|---------------|
| OpenAI | `LLM_FALLBACK_PROVIDER=openai` |
| Anthropic | `LLM_FALLBACK_PROVIDER=anthropic` |
| Google Gemini | `LLM_FALLBACK_PROVIDER=gemini` |
| Azure OpenAI | `LLM_FALLBACK_PROVIDER=azure_openai` |
| **free-claude-code** | `LLM_FALLBACK_PROVIDER=free_claude_code` |

### Using free-claude-code as provider

```python
from llm.factory import LLMFactory
from llm.types import ModelProvider

# Create provider directly
provider = LLMFactory.create_provider(ModelProvider.FREE_CLAUDE_CODE)

# Or use with model_id="free_claude_code" in agent config
```

## Project Structure

```
duckutils-agent/
├── src/
│   ├── core/           # Config, security, logging, exceptions
│   ├── db/             # Database session, models
│   ├── llm/            # LLM providers, factory, types
│   │   ├── providers/
│   │   │   ├── free_claude_code.py  # free-claude-code HTTP client
│   │   │   └── __init__.py
│   │   ├── factory.py   # Multi-provider factory
│   │   └── types.py     # Shared types
│   ├── api/            # FastAPI routes
│   └── main.py         # Application entry
├── tests/              # Unit and integration tests
├── scripts/            # Helper scripts
├── pyproject.toml      # Dependencies (uv)
└── .env.example        # Environment template
```

## Development

### Adding a new LLM provider

1. Create provider in `src/llm/providers/`
2. Implement `BaseLLMProvider` interface
3. Register in `src/llm/factory.py`
4. Add config in `src/core/config.py`

### Running with different Python versions

The project requires Python 3.14.10 exactly (see `pyproject.toml`). Use SDKMAN or uv to manage:

```bash
# With uv (recommended)
uv python install 3.14.10
uv python pin 3.14.10
```

## License

MIT

## PDF translation: optional features

All are on by default. The layout model is used only once its file is downloaded.

**Layout detection model** (keeps more tables, formulas and images untouched):

```bash
uv sync --extra dev
uv run python scripts/download_layout_model.py
```

An empty `PDF_TRANSLATION_LAYOUT_MODEL_PATH` turns it off
(Apache-2.0, 130 MB, sha256 `77afb2caa74dd13240d087d2eced91d7fcd2caebd16006a0a66162fc8707ff0e`).

**Scanned pages:** install Tesseract (`brew install tesseract`, plus `tesseract-lang` for sources other
than English). `PDF_TRANSLATION_OCR=false` turns it off.

**Context options:** `PDF_TRANSLATION_NAME_RECORD`, `PDF_TRANSLATION_MEMORY`, `PDF_TRANSLATION_RELATIONS`.

## The Claude agent route in the Docker image

The chat can send a message to a Claude Code agent running in a Herdr tab (`HERDR_*` settings,
`.env.example`). In the image this runs inside the agent's own container, as it does on a developer
machine. Files: `Dockerfile`, `docker/entrypoint`, `docker/sudoers`, `docker/claude-setup`,
`docker/duck-transcript`, `docker/duck-read-guard`.

**Claude reads only its own work folder.** The user of the chat writes what Claude is told, so this is
enforced by Claude Code, not by the prompt, with and without `--dangerously-skip-permissions`:

- a `PreToolUse` hook (`docker/duck-read-guard`, root-owned in the image), given with `--settings`,
  allows `Read` of a file that is really inside the folder (symlinks resolved, `..` refused) and the
  chat's MCP tools, and blocks everything else;
- `CLAUDE_CODE_DISABLE_ATTACHMENTS` and `CLAUDE_CODE_DISABLE_FILE_MENTIONS` stop `@/path` in a message
  from putting a file in the context without a tool call (the hook never sees that).

After a new Claude Code version, check both again with a real run. An agent that stops at a question
of Claude Code is closed; nothing the user types is put into it.

**Few agents, many conversations.** `HERDR_MAX_AGENTS` limits how many run at once.

- A message closes the finished agents of the same user's other conversations.
- When all places are still taken, the finished agent that has waited longest is closed, whoever it
  belongs to. An agent that is answering or working is never closed; only when all are does the normal
  model answer.
- A closed agent goes on with its session when its conversation returns (`claude --resume <id>`, also
  after a restart of the agent server). The id is the name of the newest transcript that has an answer
  and records this conversation's folder: `claude --resume` would also open another folder's session.
  Claude appends to the same file, so tokens and the answer are counted from where the file ended
  before the message. A session that cannot be resumed is replaced by a new one with a short recap.
  Turns that another model answered in between are not in a resumed session.

**Two users, so that Claude cannot read the agent's secrets.** `app` (uid 10001) runs uvicorn and
holds the secrets in its environment. `claude` (uid 10002, home `/home/claude`) runs the Herdr server
and every Claude, which start with an empty environment (`env -i` with `HOME`, `PATH`, `TERM`,
`LANG` and what Claude Code needs). Claude's tools run as `claude` and cannot read `app`'s files
(`/app`, `/data/upload`, `/data/log` are mode 750) or `/proc/<pid>/environ` of the agent.
- The two share only the work folder `/data/herdr/work` (group `duckwork`, mode 2770, setgid; the
  processes run with umask 002). The agent writes `CLAUDE.md`, `.mcp.json` and the attachments there
  with mode 660; Claude writes into it too.
- The agent calls `sudo -n -u claude -H herdr ...` (`HERDR_RUN_AS=claude`). `docker/sudoers` lets
  `app` run only `/usr/local/bin/herdr` and `/usr/local/bin/duck-transcript` as `claude`.
- Claude Code writes its transcripts with mode 600, so the agent reads them through
  `duck-transcript`, which lists and reads `.jsonl` files under `~/.claude/projects` of `claude` and
  nothing else (not the login).
- `docker/entrypoint` runs as root only to prepare the folders: it starts the Herdr server as
  `claude` (restarted if it ends), then `exec`s `tini` and uvicorn as `app`. No root process is left
  except `tini`, which does nothing. Do not run the container with `--user` or
  `no-new-privileges` (sudo needs its setuid bit).

**Versions** (build args): Claude Code `CLAUDE_CODE_VERSION=2.1.348` and Herdr `HERDR_VERSION=0.9.3`
with its `HERDR_SHA256`. The Claude executable is taken from the npm package in a Node build stage:
the final image has no Node. Herdr is the release binary (the installer of herdr.dev cannot pin a
version and installs to `~/.local/bin`).

**Settings in the image** (`HERDR_MCP_SECRET` is the only one to give at run time):
`HERDR_RUN_AS=claude`, `HERDR_CLAUDE_SKIP_PERMISSIONS=true` (adds `--dangerously-skip-permissions`),
`HERDR_MAX_AGENTS=1`, `HERDR_IDLE_MINUTES=10`, `HERDR_WORK_DIR=/data/herdr/work`,
`HERDR_MCP_URL=http://127.0.0.1:8002/mcp`, `HERDR_CLAUDE_HOME=/home/claude/.claude`.
`docker/claude-setup` writes, on every start and without touching the login: onboarding done, the
work folder trusted, the bypass-permissions prompt accepted (`~/.claude.json`,
`~/.claude/settings.json`), and Herdr without onboarding or update checks. Claude runs with
`DISABLE_AUTOUPDATER`, `DISABLE_TELEMETRY`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` and
`NODE_OPTIONS=--max-old-space-size=384`.

**Volumes:** `/home/claude` (the login: keep it) and `/data/herdr` (the work folders).

**Login, once** (the real login is never in the image or the repo):

```
docker exec -it duckutils-agent sudo -u claude -H claude
```

Choose the login method, sign in in the browser, paste the code, then leave with `/exit`. The login
is `~/.claude/.credentials.json` in the `/home/claude` volume. When it expires, or is missing, a chat
with a `claude/...` model answers with the default model and says "the Claude agent needs a login"
(the log has `herdr_login_needed`): run the same command again, and send the message again.

**Check it** (a fake `claude` can replace `/usr/local/bin/claude` with a read-only bind mount):
`docker exec duckutils-agent sudo -u app -H sudo -n -u claude -H herdr agent list` lists the agents;
`docker exec duckutils-agent sudo -u claude -H cat /proc/1/environ` must be refused.
