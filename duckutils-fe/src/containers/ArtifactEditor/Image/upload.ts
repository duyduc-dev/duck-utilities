import { createContext, useContext, useState } from "react";
import { KEYS, PathApi } from "platejs";
import type { PlateEditor } from "platejs/react";
import { useUploadArtifactAsset } from "@/queries/artifacts/assets";
import { ASSET_ACCEPT, assetProblem, assetUrl } from "@/utilities/artifactAssets";
import type { Message } from "@/utilities/message";

/** What the editor can do with images, for the parts of it that start an upload (the block menu, paste, drop). */
export interface ImageUploader {
  /** Opens the file picker and puts the chosen image at the cursor. */
  choose: () => void;
  /** Puts the images among `files` at the cursor; anything else is left alone. */
  insertFiles: (files: File[]) => Promise<void>;
}

export const ImageUploadContext = createContext<ImageUploader | null>(null);

/** Null when images cannot be added here. */
export const useImageUploader = () => useContext(ImageUploadContext);

/** Uploads images of an artifact and puts them in the editor. Without an artifact there is nothing to add to. */
export function useImageUploads(editor: PlateEditor, artifactId: string | undefined) {
  const upload = useUploadArtifactAsset();
  const [message, setMessage] = useState<Message>("");

  async function insertFiles(files: File[]) {
    if (!artifactId) return;
    const images = files.filter(
      (file) => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name),
    );

    for (const file of images) {
      const problem = assetProblem(file);
      if (problem) {
        setMessage(problem);
        continue;
      }
      setMessage("editor:image.uploading");
      try {
        const asset = await upload.mutateAsync({ artifactId, file });
        const image = {
          type: KEYS.img,
          url: assetUrl(asset.id),
          caption: [{ text: asset.fileName }],
          children: [{ text: "" }],
        };

        // after the block the cursor is in (an empty paragraph is replaced), never in the middle of its text
        const block = editor.api.block();
        editor.tf.withoutNormalizing(() => {
          editor.tf.insertNodes(image, {
            at: block ? PathApi.next(block[1]) : [editor.children.length],
            select: true,
          });
          if (block && editor.api.isEmpty(block[0])) editor.tf.removeNodes({ at: block[1] });
        });
        setMessage("");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "editor:image.uploadFailed");
      }
    }
  }

  function choose() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ASSET_ACCEPT;
    input.onchange = () => void insertFiles([...(input.files ?? [])]);
    input.click();
  }

  const uploader: ImageUploader | null = artifactId ? { choose, insertFiles } : null;
  return { uploader, message };
}
