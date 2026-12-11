# syntax=docker/dockerfile:1.7
# DuckUtils agent. Build context: duckutils-agent/ (CI builds it and pushes it to GHCR).
#
#   docker build -t duckutils-agent .
#   docker build --build-arg WITH_LAYOUT_MODEL=true -t duckutils-agent .   # bakes in the ~130 MB model
#
# The Python version is the one of .python-version (3.12); that file is not tracked by git, so it
# is set here.
ARG PYTHON_VERSION=3.12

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

# ---------- runtime ----------
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime

# libgomp1: onnxruntime. tesseract: OCR of scanned pages (one data package per language the
# agent knows). fonts: the translated text is written with Liberation, then DejaVu.
ARG TESSERACT_LANGS="eng deu spa fra jpn kor vie chi-sim"
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libgomp1 tesseract-ocr fonts-liberation2 fonts-dejavu-core \
        $(for lang in $TESSERACT_LANGS; do echo "tesseract-ocr-$lang"; done) \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app \
    && mkdir -p /data/upload /data/log \
    && chown -R app:app /data

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    APP_ENV=prod \
    PORT=8002 \
    LOG_DIR=/data/log \
    FILE_STORAGE_ROOT_PATH=/data/upload \
    PDF_TRANSLATION_CONCURRENCY=1 \
    MAX_CONCURRENT_RUNS=2 \
    DB_POOL_MAX_SIZE=5

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --from=builder --chown=app:app /app/ml-models ./ml-models
COPY --chown=app:app src ./src
COPY --chown=app:app assets ./assets
COPY --chown=app:app alembic ./alembic
COPY --chown=app:app alembic.ini ./

USER app
VOLUME ["/data/upload", "/data/log"]
EXPOSE 8002

# The health route is public: it does not need the API key.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8002/api/v1/health', timeout=4).status == 200 else 1)"]

# One worker: the runs are in the memory of the process, and the server has one CPU.
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8002"]
