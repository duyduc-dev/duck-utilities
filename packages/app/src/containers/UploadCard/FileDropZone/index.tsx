import { useState, type ChangeEvent, type DragEvent } from "react";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

interface FileDropZoneProps {
  fileName: string | undefined;
  /** Shown once a file is chosen. */
  readyHint: string;
  onPick: (file: File) => void;
}

export function FileDropZone({ fileName, readyHint, onPick }: FileDropZoneProps) {
  const { t } = useT();
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) onPick(file);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onPick(file);
    // Allows choosing the same file again after it was rejected.
    event.target.value = "";
  };

  return (
    <label
      onDragOver={handleDragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-muted-foreground px-4 py-10 text-center hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring",
        dragging && "bg-muted",
      )}
    >
      <UploadSimpleIcon className="size-7" aria-hidden />
      <span className="text-sm font-medium break-all">{fileName ?? t("jobs:drop.title")}</span>
      <span className="text-muted-foreground">{fileName ? readyHint : t("jobs:drop.limit")}</span>
      <input type="file" accept="application/pdf" onChange={handleChange} className="sr-only" />
    </label>
  );
}
