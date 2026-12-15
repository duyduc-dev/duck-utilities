interface ImportMetaEnv {
  /** OAuth client id for Google sign-in; the Google button is hidden when empty. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Only "true" turns the browser feature on; otherwise no ping, no hint, nothing sent. */
  readonly VITE_BROWSER_ENABLED?: string;
  /** Where "How to install" leads for the browser extension; the button is hidden when empty. */
  readonly VITE_EXTENSION_INSTALL_URL?: string;
  /** Id of the Duck browser extension, when it is not the published one. */
  readonly VITE_DUCK_EXTENSION_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
