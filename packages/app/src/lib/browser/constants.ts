import { getPlatform } from "@duckutils/platform/registry";
/** Where "How to install" leads; empty hides the button. */
export const EXTENSION_INSTALL_URL: string = import.meta.env?.VITE_EXTENSION_INSTALL_URL ?? "";
/** How long the page of the controlled tab is asked before the question is asked again. */
export const CONFIRM_SECONDS = 25;
/** Where the extension is installed from. */
export const EXTENSION_STORE_URL =
  "https://chromewebstore.google.com/detail/fmpphmckdpfcaiomopjdollfbfcedcep";

/** Whether the browser feature is on: what the platform of the app says. */
export const isBrowserEnabled = (): boolean => getPlatform().capabilities.browserExtension;
