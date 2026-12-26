# syntax=docker/dockerfile:1.7
# DuckUtils browser service. Build context: duckutils-browser/ (CI builds it and pushes it to GHCR).
#
#   docker build -t duckutils-browser .
#
# It runs untrusted web pages in headless Chromium, so it is kept apart: see deploy/docker-compose.yml.
ARG PYTHON_VERSION=3.12

# ---------- builder: the virtualenv ----------
FROM python:${PYTHON_VERSION}-slim-bookworm AS builder
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-editable

# ---------- runtime ----------
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PORT=8003

COPY --from=builder /opt/venv /opt/venv

# Chromium and the system libraries and fonts it needs, for the version of the playwright package.
# libatomic1: the Node that ships inside the playwright package needs it to run at all.
# The fonts are for pictures drawn from code (/api/v1/image): Latin with Vietnamese marks, emoji, and the
# usual sans-serif look.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libatomic1 \
        fonts-noto-core fonts-noto-color-emoji fonts-liberation \
    && playwright install --with-deps chromium-headless-shell \
    && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /ms-playwright

RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app

WORKDIR /app
COPY --chown=app:app src ./src

USER app
EXPOSE 8003

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8003/health', timeout=4).status == 200 else 1)"]

# One worker: Chromium is started once and shared; pages are limited by MAX_CONCURRENCY.
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8003"]
