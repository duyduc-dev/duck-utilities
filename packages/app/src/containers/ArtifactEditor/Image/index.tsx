import { ImageBrokenIcon } from "@phosphor-icons/react";
import { PlateElement, type PlateElementProps, useFocused, useSelected } from "platejs/react";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useAssetUrl } from "@/hooks/useAssetUrl";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { assetIdOf } from "@/utilities/artifactAssets";
import { useT } from "@/i18n";

interface ImageNode {
  url?: string;
  caption?: { text: string }[];
}

function AssetImage({ id, alt, ringed }: { id: string; alt: string; ringed: boolean }) {
  const { t } = useT();
  const { url, failed } = useAssetUrl(id);

  if (failed) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-muted-foreground">
        <ImageBrokenIcon aria-hidden className="size-4" />
        <span>{alt || t("editor:image.failed")}</span>
      </div>
    );
  }
  if (!url)
    return <Skeleton className="h-40 w-full max-w-md" aria-label={t("editor:image.loading")} />;

  return (
    <img
      src={url}
      alt={alt}
      className={cn(
        "max-h-[32rem] max-w-full rounded-lg",
        ringed && "ring-2 ring-ring ring-offset-2",
      )}
    />
  );
}

/**
 * A picture of the document. Only images of the document itself (`asset:{id}`) are shown: an address on another
 * site is not loaded, so a document cannot make the browser call somewhere else.
 */
export function ImageElement(props: PlateElementProps) {
  const { t } = useT();
  const selected = useSelected();
  const focused = useFocused();
  const node = props.element as ImageNode;
  const id = assetIdOf(node.url);
  const alt = (node.caption ?? []).map((part) => part.text).join("");

  return (
    <PlateElement {...props}>
      <div className="py-2" contentEditable={false}>
        {id ? (
          <AssetImage id={id} alt={alt} ringed={selected && focused} />
        ) : (
          <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-muted-foreground">
            <ImageBrokenIcon aria-hidden className="size-4" />
            <span>{alt || t("editor:image.elsewhere")}</span>
          </div>
        )}
      </div>
      {props.children}
    </PlateElement>
  );
}
