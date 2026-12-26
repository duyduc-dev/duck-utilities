import { ImageBrokenIcon } from "@phosphor-icons/react";
import { useAssetUrl } from "@/hooks/useAssetUrl";
import { assetIdOf } from "@/utilities/artifactAssets";
import { useT } from "@/i18n";

function AssetPicture({ id, alt }: { id: string; alt: string }) {
  const { t } = useT();
  const { url, failed } = useAssetUrl(id);

  if (failed) {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <ImageBrokenIcon aria-hidden className="size-4" />
        {alt || t("editor:image.failed")}
      </span>
    );
  }
  // a span: the image sits inside a paragraph, where a div is not allowed
  if (!url) {
    return (
      <span
        role="img"
        // the PDF export waits for these
        data-image-loading
        aria-label={t("editor:image.loading")}
        className="block h-40 w-full max-w-md animate-pulse rounded-lg bg-muted"
      />
    );
  }
  return <img src={url} alt={alt} className="max-h-[32rem] max-w-full rounded-lg" />;
}

/** An image of a Markdown text: one of a document (`asset:{id}`) is loaded with the session token. */
export function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const id = assetIdOf(src);
  if (id) return <AssetPicture id={id} alt={alt ?? ""} />;
  return <img src={src} alt={alt ?? ""} className="max-w-full rounded-lg" />;
}
