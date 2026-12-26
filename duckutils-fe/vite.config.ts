import { appAlias, appPlugins } from '@duckutils/app/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: appPlugins(),
  resolve: { alias: appAlias() },
})
