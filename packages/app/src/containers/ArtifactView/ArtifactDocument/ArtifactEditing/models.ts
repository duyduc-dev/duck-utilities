export type SaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

/** How one save ended: it worked (with the new version), it lost against another writer, or it failed. */
export type SaveResult =
  { kind: "saved"; version: number } | { kind: "conflict" } | { kind: "failed" };
