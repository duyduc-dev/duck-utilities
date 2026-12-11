import type { Artifact } from "@/api/artifacts/models";
import { ApiError } from "@/lib/http";
import type { SaveResult } from "./models";

/** Runs one save and says how it ended, so the caller does not need a try/catch. */
export async function runSave(save: () => Promise<Artifact>): Promise<SaveResult> {
  try {
    const saved = await save();
    return { kind: "saved", version: saved.version };
  } catch (error) {
    return error instanceof ApiError && error.httpStatus === 409
      ? { kind: "conflict" }
      : { kind: "failed" };
  }
}

export function statusLabel(status: string): string {
  switch (status) {
    case "saving":
      return "Saving…";
    case "saved":
      return "Saved";
    case "error":
      return "Could not save";
    default:
      return "";
  }
}
