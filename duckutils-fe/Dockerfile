# syntax=docker/dockerfile:1

# ---- build -------------------------------------------------------------------
FROM node:22-alpine AS build
ARG PNPM_VERSION=11.11.0
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /app

# The build context is the repo root (docker build -f duckutils-fe/Dockerfile .): the web app is built from the
# workspace packages it shares with the desktop app.
# Dependencies first, from the manifests alone, so this layer is reused until a lockfile or manifest changes.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY duckutils-fe/package.json duckutils-fe/
COPY duckutils-desktop/package.json duckutils-desktop/
COPY packages/app/package.json packages/app/
COPY packages/platform/package.json packages/platform/
COPY packages/ui-kit/package.json packages/ui-kit/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter duckutils-fe...

COPY packages packages
COPY duckutils-fe duckutils-fe
WORKDIR /app/duckutils-fe

# Vite reads these while building; they end up inside the JavaScript bundle (public values only).
ARG VITE_API_URL
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_APP_TITLE=DuckAI
ARG VITE_BROWSER_ENABLED=true
ENV VITE_API_URL=${VITE_API_URL} \
    VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID} \
    VITE_APP_TITLE=${VITE_APP_TITLE} \
    VITE_BROWSER_ENABLED=${VITE_BROWSER_ENABLED}

# An empty API URL would make the app call its own origin, so refuse to build without one.
RUN test -n "$VITE_API_URL" || { echo "VITE_API_URL build arg is required (e.g. https://api.duckai.asia/api)" >&2; exit 1; }
RUN pnpm build

# ---- runtime -----------------------------------------------------------------
FROM nginx:1.27-alpine
COPY duckutils-fe/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/duckutils-fe/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
    CMD wget -qO /dev/null http://127.0.0.1/healthz || exit 1
