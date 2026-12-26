interface ImportMetaEnv {
  /** OAuth client id for Google sign-in; the Google button is hidden when empty. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** "true" or "false" decides; unset, the feature is on in a production build and off in development. */
  readonly VITE_BROWSER_ENABLED?: string;
  /** Where "How to install" leads for the browser extension; the button is hidden when empty. */
  readonly VITE_EXTENSION_INSTALL_URL?: string;
  /** Id of the DuckAI browser extension, tried before the store's and the development one. */
  readonly VITE_DUCK_EXTENSION_ID?: string;
  /** Desktop app: "false" turns the browser bridge (Rust commands `browser_*`) off. */
  readonly VITE_DESKTOP_BROWSER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
