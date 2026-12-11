/** A document refers to an image it holds as `asset:{id}`; the image is loaded with the session token. */
const ASSET_PREFIX = "asset:";

export const assetUrl = (id: string): string => `${ASSET_PREFIX}${id}`;

/** The id in `asset:{id}`, or undefined when the address is anything else (such images are not shown). */
export function assetIdOf(url: unknown): string | undefined {
  if (typeof url !== "string" || !url.startsWith(ASSET_PREFIX)) return undefined;
  const id = url.slice(ASSET_PREFIX.length);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : undefined;
}

/** The largest image the server takes. */
export const MAX_ASSET_BYTES = 5 * 1024 * 1024;

/** The kinds of image the server takes, for the file picker. */
export const ASSET_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif";

/** Why an image cannot be uploaded, or an empty string if it can. */
export function assetProblem(file: File): string {
  if (!/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
    return `${file.name}: only png, jpg, webp and gif images can be added.`;
  }
  if (file.size === 0) return `${file.name}: this file is empty.`;
  if (file.size > MAX_ASSET_BYTES) return `${file.name}: larger than 5 MB.`;
  return "";
}
