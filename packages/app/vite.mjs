// What a Vite app needs to render the DuckAI app: the plugins (routes, React Compiler, Tailwind), the `@` alias
// and the texts. Used by the web and the desktop app, so both build the app the same way.
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(root, "src");
const locales = path.join(root, "locales");

const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  );

/** Serves the texts at /locales while developing and puts them in the build. */
function localesPlugin() {
  return {
    name: "duckutils-locales",
    configureServer(server) {
      server.middlewares.use("/locales", (request, response, next) => {
        const file = path.join(locales, decodeURIComponent((request.url ?? "").split("?")[0]));
        if (!file.startsWith(locales) || !existsSync(file) || !statSync(file).isFile()) return next();
        response.setHeader("Content-Type", "application/json");
        createReadStream(file).pipe(response);
      });
    },
    generateBundle() {
      for (const file of listFiles(locales)) {
        this.emitFile({
          type: "asset",
          fileName: `locales/${path.relative(locales, file).split(path.sep).join("/")}`,
          source: readFileSync(file),
        });
      }
    },
  };
}

export function appPlugins() {
  return [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: path.join(src, "routes"),
      generatedRouteTree: path.join(src, "routeTree.gen.ts"),
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    localesPlugin(),
  ];
}

export function appAlias() {
  return { "@": src };
}
