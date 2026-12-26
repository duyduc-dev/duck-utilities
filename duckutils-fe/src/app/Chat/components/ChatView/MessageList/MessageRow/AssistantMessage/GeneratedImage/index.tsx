import { useState } from "react";
import { ImageBrokenIcon } from "@phosphor-icons/react";
import type { Attachment } from "@/api/chat/models";
import { Lightbox } from "@/app/Chat/components/ChatView/MessageList/MessageRow/UserMessage/AttachmentGrid";
import { useAttachmentUrl } from "@/hooks/useAttachmentUrl";
import { useT } from "@/i18n";

interface GeneratedImageProps {
  image: Attachment;
}

export function GeneratedImage({ image }: GeneratedImageProps) {
  const { t } = useT();
  const { url, failed } = useAttachmentUrl(image.id);
  const [open, setOpen] = useState(false);

  function handleOpen() {
    setOpen(true);
  }

  function handleClose() {
    setOpen(false);
  }

  let preview = <span className="block size-64 animate-pulse bg-muted" />;
  if (url) {
    preview = <img src={url} alt={image.fileName} className="max-h-96 max-w-full object-contain" />;
  } else if (failed) {
    preview = <ImageBrokenIcon aria-label={t("chat:image.unavailable")} className="m-6 size-6" />;
  }

  return (
    <>
      <button
        type="button"
        disabled={!url}
        aria-label={t("chat:image.enlarge", { name: image.fileName })}
        onClick={handleOpen}
        className="w-fit max-w-full overflow-hidden rounded-xl border border-border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
      >
        {preview}
      </button>
      {open && url ? <Lightbox image={image} url={url} onClose={handleClose} /> : null}
    </>
  );
}
