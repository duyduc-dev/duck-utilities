import { defineManifest } from "@crxjs/vite-plugin";
import { ALLOWED_MATCHES } from "./src/lib/config.ts";

const icons = { 32: "icons/icon-32.png", 128: "icons/icon-128.png", 180: "icons/icon-180.png" };

export default defineManifest({
  manifest_version: 3,
  name: "DuckAI",
  version: "0.2.0",
  // Fixed public key so an unpacked build always has the ID klggplicefmehhpbaclogmkejbhompjb. "pnpm zip"
  // leaves it out: the Web Store gives its own ID.
  key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAnOFJD5wwxVAmaBSGMTA4zd9XlKXMWtpRrcfrdropAH9MlppzF+D5J4QZUKXYT5AYZejBD/4GeVP2XU8bA8idAGQmI7uJOyq6FHywiEcs0M2/5EA/M5cVqwQtALVRxPltkgYxzNHhC/jl+eIydartD7fi4yjluFNW8oSQkl4s39OaQlMTL4RJpWWGl/sdQeY51qbETlfVzl4hBdTOfyBthiYtkgPCERwGXI6FqBoNXFhUwa13L2q8Xy2NOETnkd9C7ONMmBT15P6dN9RK29CftV2NXHKOAGAnNsQNk6AzbNwwFobnLBW55iPALWaP6aXAjK7Jp52mkpfWDX4cBqnrGQIDAQAB",
  description: "Lets DuckAI see, read and act on your tabs. Works on its own and asks before risky steps; Manual mode asks before clicks and typing.",
  icons,
  permissions: ["alarms", "debugger", "scripting", "sidePanel", "storage", "tabGroups", "tabs"],
  // Lets the scripting fallback run in any web page when the debugger cannot attach.
  host_permissions: ["http://*/*", "https://*/*"],
  externally_connectable: { matches: ALLOWED_MATCHES },
  action: { default_title: "Open DuckAI", default_icon: icons },
  side_panel: { default_path: "src/sidepanel/index.html" },
  background: { service_worker: "src/background/index.ts", type: "module" },
});
