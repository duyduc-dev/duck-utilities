import { crx } from "@crxjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import manifest from "./manifest.config.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest })],
  // 5173 is the frontend's dev server
  server: { port: 5174, strictPort: true, cors: { origin: [/^chrome-extension:\/\//] } },
});
