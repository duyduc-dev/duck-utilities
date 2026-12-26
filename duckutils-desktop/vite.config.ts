import { appAlias, appPlugins } from '@duckutils/app/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Tauri expects a fixed port; keep Vite from hiding Rust errors.
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  plugins: appPlugins(),
  resolve: { alias: appAlias() },
})
