import { downloadArtifactAsset } from "@/api/artifacts";
import { useBlobUrl } from "./useBlobUrl";

/** An object URL for an image of a document, loaded with the session token. */
export function useAssetUrl(id: string): { url: string | undefined; failed: boolean } {
  return useBlobUrl(id, async () => (await downloadArtifactAsset(id)).blob);
}
