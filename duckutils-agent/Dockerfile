# syntax=docker/dockerfile:1.7
# DuckUtils agent. Build context: duckutils-agent/ (CI builds it and pushes it to GHCR).
#
#   docker build -t duckutils-agent .
#   docker build --build-arg WITH_LAYOUT_MODEL=true -t duckutils-agent .   # bakes in the ~130 MB model
#
# The Python version is the one of .python-version (3.12); that file is not tracked by git, so it
# is set here.
ARG PYTHON_VERSION=3.12
ARG NODE_VERSION=22
ARG CLAUDE_CODE_VERSION=2.1.348
ARG HERDR_VERSION=0.9.3
# the sha256 of herdr-linux-x86_64 of that version: the "releases" part of https://herdr.dev/latest.json
ARG HERDR_SHA256=18a8dc65f1c2fa485884344356dea1cfd911c6f06cf46fa78e193f4087f4dba7

# ---------- builder: the virtualenv ----------
FROM python:${PYTHON_VERSION}-slim-bookworm AS builder
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app

# Dependencies first: this layer changes only when pyproject.toml or uv.lock does.
# The default `dev` group holds only alembic, which `alembic upgrade head` needs in production.
# pytest, ruff and the rest are optional-dependencies and are not installed.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-editable

# Optional: the layout detection model. It is not in git (/ml-models/ is ignored).
ARG WITH_LAYOUT_MODEL=false
COPY scripts/download_layout_model.py scripts/
RUN mkdir -p ml-models && if [ "$WITH_LAYOUT_MODEL" = "true" ]; then python scripts/download_layout_model.py; fi

# ---------- claude: Claude Code, from npm ----------
# The package holds one native executable (no Node at run time): only that file is kept, so
# neither Node nor npm is in the final image. The official Node image has the same Debian as the
# runtime stage, so the executable runs there.
FROM node:${NODE_VERSION}-bookworm-slim AS claude
ARG CLAUDE_CODE_VERSION
RUN npm install --global --no-audit --no-fund @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
    && cp "$(readlink -f "$(command -v claude)")" /claude \
    && /claude --version

# ---------- runtime ----------
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime

# The Claude agent route (HERDR_*): the agent runs Claude Code in Herdr tabs inside this container.
#   git, bash, curl, ca-certificates: what Claude Code and Herdr use
#   sudo: the agent (app) calls the herdr of the user `claude`, and nothing else (docker/sudoers)
#   tini: pid 1, reaps the processes of the tabs
# libgomp1: onnxruntime. tesseract: OCR of scanned pages (one data package per language the
# agent knows). fonts: the translated text is written with Liberation, then DejaVu.
ARG TESSERACT_LANGS="eng deu spa fra jpn kor vie chi-sim"
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        git bash curl ca-certificates sudo tini \
        libgomp1 tesseract-ocr fonts-liberation2 fonts-dejavu-core \
        $(for lang in $TESSERACT_LANGS; do echo "tesseract-ocr-$lang"; done) \
    && rm -rf /var/lib/apt/lists/*

# Two users. `app` runs the agent (uvicorn) and holds its secrets in its environment. `claude` runs
# Claude Code and Herdr, whose tools (Read and the chat's tools) must not see those secrets: another
# user, so it cannot read /proc/<pid>/environ or the files of `app`. They share only the group
# `duckwork`, which owns the work folder of the conversations (setgid, mode 2770).
RUN groupadd --system --gid 10001 app \
    && groupadd --system --gid 10002 claude \
    && groupadd --system --gid 10003 duckwork \
    && useradd --system --uid 10001 --gid app --groups duckwork --home-dir /app --shell /usr/sbin/nologin app \
    && useradd --uid 10002 --gid claude --groups duckwork --create-home --home-dir /home/claude --shell /bin/bash claude \
    && mkdir -p /data/upload /data/log /data/herdr \
    && chown app:app /data/upload /data/log \
    && chown root:duckwork /data/herdr \
    && chmod 750 /data/upload /data/log /data/herdr

# Herdr: the release binary of that version, checked against its sha256. (The installer of
# herdr.dev always takes the latest version and puts it in ~/.local/bin of the user that runs it.)
ARG HERDR_VERSION
ARG HERDR_SHA256
RUN curl -fsSL --retry 3 -o /usr/local/bin/herdr \
        "https://github.com/herdrdev/herdr/releases/download/v${HERDR_VERSION}/herdr-linux-x86_64" \
    && echo "${HERDR_SHA256}  /usr/local/bin/herdr" | sha256sum --check - \
    && chmod 755 /usr/local/bin/herdr \
    && herdr --version

COPY --from=claude /claude /usr/local/bin/claude
COPY --chmod=755 docker/entrypoint /usr/local/bin/duck-entrypoint
COPY --chmod=755 docker/claude-setup /usr/local/bin/claude-setup
COPY --chmod=755 docker/duck-transcript /usr/local/bin/duck-transcript
# limits what a chat agent may read; owned by root, so Claude cannot change it
COPY --chmod=755 docker/duck-read-guard /usr/local/bin/duck-read-guard
COPY --chmod=440 docker/sudoers /etc/sudoers.d/duck-agent

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    APP_ENV=prod \
    PORT=8002 \
    LOG_DIR=/data/log \
    FILE_STORAGE_ROOT_PATH=/data/upload \
    PDF_TRANSLATION_CONCURRENCY=1 \
    MAX_CONCURRENT_RUNS=2 \
    DB_POOL_MAX_SIZE=5 \
    HERDR_RUN_AS=claude \
    HERDR_CLAUDE_SKIP_PERMISSIONS=true \
    HERDR_MAX_AGENTS=1 \
    HERDR_IDLE_MINUTES=10 \
    HERDR_WORK_DIR=/data/herdr/work \
    HERDR_MCP_URL=http://127.0.0.1:8002/mcp \
    HERDR_CLAUDE_HOME=/home/claude/.claude
# HERDR_MCP_SECRET is not here: it comes from the environment of the container at run time.

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
# the agent's files are for `app` only: Claude (another user) cannot read them
RUN chown app:app /app && chmod 750 /app
COPY --from=builder --chown=app:app --chmod=u=rwX,g=rX,o= /app/ml-models ./ml-models
COPY --chown=app:app --chmod=u=rwX,g=rX,o= src ./src
COPY --chown=app:app --chmod=u=rwX,g=rX,o= assets ./assets
COPY --chown=app:app --chmod=u=rwX,g=rX,o= alembic ./alembic
COPY --chown=app:app --chmod=u=rwX,g=rX,o= alembic.ini ./

# /data/herdr: the work folders of the Claude agent. /home/claude: the login of Claude (a volume,
# see the README: the login is made once with `docker exec`).
VOLUME ["/data/upload", "/data/log", "/data/herdr", "/home/claude"]
EXPOSE 8002

# The health route is public: it does not need the API key.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8002/api/v1/health', timeout=4).status == 200 else 1)"]

# The entrypoint starts as root, prepares the folders, starts Herdr as `claude` and the agent as `app`
# (see docker/entrypoint).
# One worker: the runs are in the memory of the process, and the server has one CPU.
ENTRYPOINT ["/usr/local/bin/duck-entrypoint"]
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8002"]
