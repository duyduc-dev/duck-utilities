import type { Artifact } from "@/api/artifacts/models";
import { ApiError } from "@/lib/http";
import type { SaveResult } from "./models";
import type { Translate } from "@/i18n/models";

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

export function statusLabel(status: string, t: Translate): string {
  switch (status) {
    case "saving":
      return t("artifacts:save.saving");
    case "saved":
      return t("artifacts:save.saved");
    case "error":
      return t("artifacts:save.failed");
    default:
      return "";
  }
}
