import { CheckIcon, CopyIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import type { PanelFile } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";

interface FilePanelProps {
  file: PanelFile;
  onClose: () => void;
}

export function FilePanel({ file, onClose }: FilePanelProps) {
  const { copied, copy } = useCopy();

  const handleDownload = () => saveBlob(new Blob([file.code], { type: "text/plain" }), file.name);

  return (
    <aside
      aria-label="File"
      className="flex max-h-[60vh] shrink-0 flex-col border-t bg-sidebar text-xs lg:max-h-none lg:w-[28rem] lg:border-t-0 lg:border-l"
    >
      <div className="flex min-h-12 items-center justify-between gap-2 border-b pr-2 pl-4">
        <h2 className="truncate font-medium">{file.name}</h2>
        <div className="flex gap-0.5">
          <Button variant="ghost" size="sm" onClick={() => copy(file.code)}>
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="ghost" size="sm" onClick={handleDownload}>
            <DownloadSimpleIcon aria-hidden />
            Download
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Close file panel" onClick={onClose}>
            <XIcon aria-hidden />
          </Button>
        </div>
      </div>
      <pre className="m-0 flex-1 overflow-auto p-4 leading-relaxed">
        <code>{file.code}</code>
      </pre>
    </aside>
  );
}
