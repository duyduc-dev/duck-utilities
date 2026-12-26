import {
  DownloadSimpleIcon,
  FilePdfIcon,
  FileTextIcon,
  SpinnerGapIcon,
} from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";

interface DownloadMenuProps {
  /** The PDF is being made. */
  pending: boolean;
  /** The last PDF could not be made. */
  failed: boolean;
  onDownload: () => void;
  onDownloadPdf: () => void;
}

export function DownloadMenu({ pending, failed, onDownload, onDownloadPdf }: DownloadMenuProps) {
  const { t } = useT();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" disabled={pending} data-tour="download">
            {pending ? (
              <SpinnerGapIcon aria-hidden className="animate-spin" />
            ) : (
              <DownloadSimpleIcon aria-hidden />
            )}
            <span className="@max-2xl:sr-only">{t("common:actions.download")}</span>
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuItem onClick={onDownload}>
          <FileTextIcon />
          Markdown (.md)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onDownloadPdf}>
          <FilePdfIcon />
          {failed ? t("artifacts:pdfFailed") : "PDF (.pdf)"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
