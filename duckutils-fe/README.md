# duckutils-fe

The web app. It is a thin shell: `src/main.tsx` renders `<App platform={…} />` from `@duckutils/app` with the web
platform, and `src/styles.css` pulls in the design system. Everything else lives in the workspace packages:

| Package                | What it holds                                                              |
|------------------------|-----------------------------------------------------------------------------|
| `packages/ui-kit`      | design tokens, glass styles, base components, visual hooks                  |
| `packages/platform`    | the `Platform` interface, its React provider, the web implementation        |
| `packages/app`         | routes, pages, containers, queries, the texts (`locales/`)                  |

## Run

From the repo root (one `pnpm-lock.yaml` for all of it):

```bash
pnpm install
pnpm --filter duckutils-fe dev        # http://localhost:5173
pnpm --filter duckutils-fe build      # type-check and build into duckutils-fe/dist
pnpm lint                             # every package
pnpm i18n:check                       # vi and en keys match, no text left in the code
```

Or from this folder: `pnpm dev`, `pnpm build`.

Environment: copy `.env.example` to `.env` (`VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`, …).

## Docker

The image is built from the **repo root**, because the app uses the packages:

```bash
docker build -f duckutils-fe/Dockerfile --build-arg VITE_API_URL=https://api.example.com/api .
```
