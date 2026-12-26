import { createRoot } from "react-dom/client";
import { App } from "@duckutils/app";
import { createWebPlatform, isBrowserFeatureOn } from "@duckutils/platform/web";
import "./styles.css";

// the web talks to the API directly and keeps the session in local storage
const platform = createWebPlatform({
  apiUrl: import.meta.env.VITE_API_URL ?? "http://localhost:8080/api",
  browserExtension: isBrowserFeatureOn(import.meta.env.VITE_BROWSER_ENABLED, import.meta.env.PROD),
  extensionId: import.meta.env.VITE_DUCK_EXTENSION_ID,
});

createRoot(document.getElementById("root")!).render(<App platform={platform} />);
