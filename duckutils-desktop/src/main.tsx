import { createRoot } from "react-dom/client";
import { App } from "@duckutils/app";
import { createDesktopPlatform } from "./platform";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App platform={createDesktopPlatform()} />);
