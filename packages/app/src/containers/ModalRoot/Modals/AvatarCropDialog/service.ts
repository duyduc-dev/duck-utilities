import type { Area } from "react-easy-crop";

/** The side of the picture that is uploaded. */
const SIZE = 512;

/** The square cut out of the picture, as WebP, or as JPEG where the browser cannot write WebP. */
export async function cropToBlob(url: string, area: Area): Promise<Blob> {
  const image = new Image();
  image.src = url;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, SIZE, SIZE);

  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  const webp = await encode("image/webp");
  if (webp?.type === "image/webp") return webp;

  // JPEG has no transparency: what shows through is white, not black
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, SIZE, SIZE);
  const jpeg = await encode("image/jpeg");
  if (!jpeg) throw new Error("errors:other");
  return jpeg;
}
