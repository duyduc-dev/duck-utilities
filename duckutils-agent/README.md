# DuckAI Agent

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

## Skills and pictures from code

A **skill** is a set of instructions the chat model loads only when a task needs them, so the system
prompt stays short and cached. The system prompt lists the skills (`name: description`, one block, the same
text on every run) and tells the model to call `load_skill(name)` once before a task a skill covers.

Add a skill:

1. Make a folder `src/skills/<name>/` (letters, digits, `_`, `-`) with a `SKILL.md`:

   ```markdown
   ---
   name: <name>
   description: one line: when to use the skill
   ---
   The instructions, in markdown.
   ```

   The `name` must equal the folder name. A broken skill (bad frontmatter, no text, a name that does not
   match) stops the server at start, on purpose.
2. Optional: put more text files in the folder (`.md .txt .json .csv .svg .html .css`, each under 100 KB)
   and name them in `SKILL.md`. The model reads one with `load_skill(name, file="styles/x.md")`. Only files
   inside that skill's folder can be read: `..`, absolute paths and links out of the folder are refused.
3. Nothing else: the registry (`src/skills/skill_registry.py`) loads the folder once at start, and the
   prompt block and the `load_skill` tool follow it. Add a test in `tests/test_skills.py` if the skill has
   rules worth pinning.

`load_skill` is in the default `CHAT_TOOLS`. A server whose `.env` sets `CHAT_TOOLS` by hand must add
`load_skill` to it, or the skills block and the tool are left out of the chat.

The first skill, `image`, teaches `generate_image`: the model writes SVG (or HTML for a poster) and the
browser service (`duckutils-browser`, `POST /api/v1/image`) renders it to a PNG with the network switched off.
The formats are `svg` and `html` (no scripts) and `webgl` (3D and shaders with a vendored three.js; the only
mode that runs JavaScript, closed in a separate renderer, one render at a time, 10 s limit). There is no image provider and no key. `ask_illustrator` stays as an optional subagent.
The PNG, and the SVG source for an SVG, are attached to the reply. The browser service image needs fonts
(`fonts-noto-core`, `fonts-noto-color-emoji`, `fonts-liberation`, already in its Dockerfile).

## The Claude agent route in the Docker image

The chat can send a message to Claude Code, run headless (`claude --print --output-format stream-json`,
one process for each message; `HERDR_*` settings, `.env.example`). The text, the thinking and the
tools reach the user as Claude writes them, and the usage is the one Claude reports. A conversation
goes on with `claude --resume <session id>` (the id is kept in `.claude-session` in the work folder).
The route needs the `claude` command and `HERDR_MCP_SECRET`: without them the normal model answers
and the Claude models are not listed.

**The flag `claude_agent` is OFF by default.** The backend feature flag `claude_agent` (formerly
`herdr_chat`) decides, per user, whether the Claude models are listed and used. When the backend does
not list the flag, or cannot be reached, it is **off**: the Claude models are hidden and the normal
model answers. (Until the backend sends `claude_agent`, the agent reads the old key `herdr_chat`
instead.) Only `prompt_cache` is on by default. The `HERDR_*` names come from the first version of the route,
which ran Claude in Herdr tabs. Files: `Dockerfile`, `docker/entrypoint`, `docker/sudoers`,
`docker/claude-setup`, `docker/duck-read-guard`.

**Claude reads only its own work folder.** The user of the chat writes what Claude is told, so this is
enforced by Claude Code, not by the prompt, with and without `--dangerously-skip-permissions`:

- a `PreToolUse` hook (`docker/duck-read-guard`, root-owned in the image), given with `--settings`,
  allows `Read` of a file that is really inside the folder (symlinks resolved, `..` refused) and the
  chat's MCP tools, and blocks everything else;
- `CLAUDE_CODE_DISABLE_ATTACHMENTS` and `CLAUDE_CODE_DISABLE_FILE_MENTIONS` stop `@/path` in a message
  from putting a file in the context without a tool call (the hook never sees that);
- no shell or editor (`--tools Read`), no Chrome (`--no-chrome`), and `--permission-prompts none`: no
  question can block a turn, a tool that is not allowed is refused. The message goes in on the input,
  never on the command line.

After a new Claude Code version, check these again with a real run.

**Two users, so that Claude cannot read the agent's secrets.** `app` (uid 10001) runs uvicorn and
holds the secrets in its environment. `claude` (uid 10002, home `/home/claude`) runs every Claude,
which starts with a clean environment (sudo, with only the variables the agent gives). Claude's tools
run as `claude` and cannot read `app`'s files (`/app`, `/data/upload`, `/data/log` are mode 750) or
`/proc/<pid>/environ` of the agent.
- The two share only the work folder `/data/herdr/work` (group `duckwork`, mode 2770, setgid; the
  processes run with umask 002). The agent writes `CLAUDE.md`, `.mcp.json` and the attachments there
  with mode 660; Claude writes into it too.
- The agent runs `sudo -n -u claude -H VAR=value ... claude ...` (`HERDR_RUN_AS=claude`).
  `docker/sudoers` lets `app` run only `/usr/local/bin/claude` as `claude`, with `SETENV`.
- `docker/entrypoint` runs as root only to prepare the folders and set Claude up (`claude-setup`),
  then `exec`s `tini` and uvicorn as `app`. No root process is left except `tini`, which does
  nothing. Do not run the container with `--user` or `no-new-privileges` (sudo needs its setuid bit).

**Versions** (build arg): Claude Code `CLAUDE_CODE_VERSION=2.1.348`. The Claude executable is taken
from the npm package in a Node build stage: the final image has no Node.

**Settings in the image** (`HERDR_MCP_SECRET` is the only one to give at run time):
`HERDR_RUN_AS=claude`, `HERDR_CLAUDE_SKIP_PERMISSIONS=true` (adds `--dangerously-skip-permissions`),
`HERDR_WORK_DIR=/data/herdr/work`, `HERDR_MCP_URL=http://127.0.0.1:8002/mcp`.
`docker/claude-setup` writes, on every start and without touching the login: onboarding done, the
work folder trusted, the bypass-permissions prompt accepted (`~/.claude.json`,
`~/.claude/settings.json`). Claude runs with `DISABLE_AUTOUPDATER`, `DISABLE_TELEMETRY`,
`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` and `NODE_OPTIONS=--max-old-space-size=384`.

**Volumes:** `/home/claude` (the login: keep it) and `/data/herdr` (the work folders).

**Login, once** (the real login is never in the image or the repo):

```
docker exec -it duckutils-agent sudo -u claude -H claude
```

Choose the login method, sign in in the browser, paste the code, then leave with `/exit`. The login
is `~/.claude/.credentials.json` in the `/home/claude` volume. When it expires, or is missing, a chat
with a `claude/...` model answers with the default model and says "the Claude agent needs a login"
(the log has `claude_login_needed`): run the same command again, and send the message again.

**Check it** (a fake `claude` can replace `/usr/local/bin/claude` with a read-only bind mount):
`docker exec duckutils-agent sudo -u claude -H cat /proc/1/environ` must be refused.
