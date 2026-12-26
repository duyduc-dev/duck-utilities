/**
 * A picture as a JPEG no wider than `width`, drawn on a canvas, so what is kept in memory is small. A picture
 * already narrower is not made larger. Rejects when the picture cannot be read.
 */
export function shrinkImage(image: string, width: number, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => {
      const scale = Math.min(1, width / picture.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("No canvas"));
        return;
      }
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    picture.onerror = () => reject(new Error("The picture could not be read"));
    picture.src = image;
  });
}
