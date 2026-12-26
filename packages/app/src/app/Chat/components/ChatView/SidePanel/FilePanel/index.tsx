import { CheckIcon, CopyIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import type { PanelFile } from "@/app/Chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { CodeView } from "@/containers/CodeView";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";
import { useT } from "@/i18n";

interface FilePanelProps {
  file: PanelFile;
  onClose: () => void;
}

export function FilePanel({ file, onClose }: FilePanelProps) {
  const { t } = useT();
  const { copied, copy } = useCopy();

  const handleDownload = () => saveBlob(new Blob([file.code], { type: "text/plain" }), file.name);

  return (
    <aside
      aria-label={t("chat:file.panel")}
      className="flex h-full min-h-0 w-full flex-col bg-sidebar text-xs"
    >
      <div className="flex min-h-12 items-center justify-between gap-2 border-b pr-2 pl-4">
        <h2 className="truncate font-medium">{file.name}</h2>
        <div className="flex gap-0.5">
          <Button variant="ghost" size="sm" onClick={() => copy(file.code)}>
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {copied ? t("common:actions.copied") : t("common:actions.copy")}
          </Button>
          <Button variant="ghost" size="sm" onClick={handleDownload}>
            <DownloadSimpleIcon aria-hidden />
            {t("common:actions.download")}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("chat:file.close")}
            onClick={onClose}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
      </div>
      <CodeView
        code={file.code}
        // by the file's ending
        language={file.name.split(".").pop()}
        className="flex-1 overflow-auto p-4 leading-relaxed"
      />
    </aside>
  );
}
