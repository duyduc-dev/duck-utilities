# duckutils-desktop

The desktop app: a Tauri shell around the same app as the web (`@duckutils/app`). `src/main.tsx` renders it with
`src/platform.ts`, the desktop platform. The Rust side it must provide is in
[`packages/platform/DESKTOP_CONTRACT.md`](../packages/platform/DESKTOP_CONTRACT.md): in the app, HTTP goes
UI → Rust → backend, the session is in the Keychain, and a WebSocket bridge on `127.0.0.1:47821` serves the browser
extension. `VITE_API_URL` is compiled into both the webview and Rust (`src-tauri/build.rs`). Under `dev:web` there is
no Rust, so the web platform stands in. Rust tests: `cargo test` and `cargo clippy --all-targets` in `src-tauri`.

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
