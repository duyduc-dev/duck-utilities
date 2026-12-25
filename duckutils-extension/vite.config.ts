import { crx } from "@crxjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import manifest from "./manifest.config.ts";

// Vite runs this file in Node; this is all of Node it needs, so no @types/node.
declare const process: { env: Record<string, string | undefined> };

// "pnpm zip": the Chrome Web Store build, in its own folder so it never replaces the unpacked one.
const store = process.env.STORE_BUILD === "1";

export default defineConfig({
  define: { __STORE_BUILD__: JSON.stringify(store) },
  plugins: [react(), tailwindcss(), crx({ manifest })],
  // the approval window is opened by url, so the manifest does not name it
  build: { outDir: store ? "dist-store" : "dist", rollupOptions: { input: { approve: "src/approve/index.html" } } },
  // 5173 is the frontend's dev server
  server: { port: 5174, strictPort: true, cors: { origin: [/^chrome-extension:\/\//] } },
});
