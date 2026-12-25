import type { ParseKeys, TFunction } from "i18next";

/** The languages the app is written in. */
export type AppLanguage = "vi" | "en";

export interface Languages {
  VI: "vi";
  EN: "en";
}

export type Namespaces = readonly [
  "common",
  "errors",
  "auth",
  "nav",
  "chat",
  "dashboard",
  "jobs",
  "artifacts",
  "editor",
  "admin",
  "settings",
  "privacy",
];

export type Translate = TFunction<Namespaces>;
export type TextKey = ParseKeys<Namespaces>;
