# duckutils-desktop

The desktop app: a Tauri shell around the same app as the web (`@duckutils/app`). `src/main.tsx` renders it with
`src/platform.ts`, the desktop platform. The Rust side it must provide is in
[`packages/platform/DESKTOP_CONTRACT.md`](../packages/platform/DESKTOP_CONTRACT.md). Until it exists, the platform
calls the API at `VITE_API_URL` like the web does.

## Run

From the repo root:

```bash
pnpm install
pnpm --filter duckutils-desktop dev          # tauri dev: Vite on :1420 and the window
pnpm --filter duckutils-desktop dev:web      # only the webview, in a browser
pnpm --filter duckutils-desktop build        # tauri build
```

Extra routes of the desktop go in `<App extraRoutes={…} />`; make them with `getParentRoute: () => rootRoute`
(`rootRoute` from `@duckutils/app/router`).
