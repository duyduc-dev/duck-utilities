import { useEffect, useRef, useState } from "react";
import { DownloadSimpleIcon, FileTextIcon, ImageBrokenIcon, XIcon } from "@phosphor-icons/react";
import { downloadAttachment } from "@/api/chat";
import type { Attachment } from "@/api/chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useAttachmentUrl } from "@/hooks/useAttachmentUrl";
import { formatSize, isPicture } from "@/utilities/attachments";
import { useT } from "@/i18n";

export function Lightbox({
  image,
  url,
  onClose,
}: {
  image: Attachment;
  url: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={image.fileName}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
      className="m-auto max-h-[calc(90svh-2*var(--titlebar-inset))] max-w-[90vw] bg-transparent p-0 backdrop:bg-black/70"
    >
      <div className="relative">
        <img src={url} alt={image.fileName} className="max-h-[calc(90svh-2*var(--titlebar-inset))] max-w-[90vw] rounded-lg" />
        <Button
          variant="secondary"
          size="icon-sm"
          className="absolute top-2 right-2 rounded-full"
          aria-label={t("chat:image.closePreview")}
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
    </dialog>
  );
}

function Thumbnail({ image }: { image: Attachment }) {
  const { t } = useT();
  const { url, failed } = useAttachmentUrl(image.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!url}
        aria-label={t("chat:image.enlarge", { name: image.fileName })}
        onClick={() => setOpen(true)}
        className="size-24 overflow-hidden rounded-lg border border-border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
      >
        {url ? (
          <img src={url} alt={image.fileName} className="size-full object-cover" />
        ) : failed ? (
          <ImageBrokenIcon aria-label={t("chat:image.unavailable")} className="m-auto size-5" />
        ) : (
          <span className="block size-full animate-pulse bg-muted" />
        )}
      </button>
      {open && url ? <Lightbox image={image} url={url} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function FileChip({ file }: { file: Attachment }) {
  const { t, language } = useT();
  const [problem, setProblem] = useState(false);

  const download = async () => {
    setProblem(false);
    try {
      const { blob } = await downloadAttachment(file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setProblem(true);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void download()}
      aria-label={t("chat:image.download", { name: file.fileName })}
      className="inline-flex max-w-64 items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{file.fileName}</span>
        <span className={problem ? "text-destructive" : "text-muted-foreground"}>
          {problem ? t("chat:image.downloadFailed") : formatSize(file.sizeBytes, language)}
        </span>
      </span>
      <DownloadSimpleIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function AttachmentGrid({ attachments }: { attachments: Attachment[] }) {
  const list = attachments ?? [];
  const images = list.filter(isPicture);
  const files = list.filter((attachment) => !isPicture(attachment));
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1.5">
      {images.length > 0 ? (
        <div className="flex flex-wrap justify-end gap-1.5">
          {images.map((image) => (
            <Thumbnail key={image.id} image={image} />
          ))}
        </div>
      ) : null}
      {files.length > 0 ? (
        <div className="flex flex-wrap justify-end gap-1.5">
          {files.map((file) => (
            <FileChip key={file.id} file={file} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
