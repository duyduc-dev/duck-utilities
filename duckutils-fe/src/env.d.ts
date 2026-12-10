interface ImportMetaEnv {
  /** OAuth client id for Google sign-in; the Google button is hidden when empty. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
