import { Link } from "@tanstack/react-router";
import {
  ArrowsOutSimpleIcon,
  ChatCircleIcon,
  CheckIcon,
  CopyIcon,
  DownloadSimpleIcon,
  FilePdfIcon,
  FileTextIcon,
  SpinnerGapIcon,
  LinkSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { Artifact } from "@/api/artifacts/models";
import { Button, buttonVariants } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";
import { useArtifactPdf } from "@/queries/artifacts/pdf";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";
import type { ArtifactMode, ArtifactViewVariant } from "../models";
import { MODES } from "../constants";
import { artifactLink, markdownFileName, pdfFileName } from "../service";
import { ArtifactChats } from "./ArtifactChats";
import { ArtifactHistory } from "./ArtifactHistory";
import { ArtifactTitle } from "./ArtifactTitle";
import { useT } from "@/i18n";

interface ArtifactHeaderProps {
  artifact: Artifact;
  variant: ArtifactViewVariant;
  mode: ArtifactMode;
  onModeChange: (mode: ArtifactMode) => void;
  onClose?: () => void;
  /** The document went back to an earlier version. */
  onRestored: () => void;
}

export function ArtifactHeader({
  artifact,
  variant,
  mode,
  onModeChange,
  onClose,
  onRestored,
}: ArtifactHeaderProps) {
  const { t } = useT();
  const text = useCopy();
  const link = useCopy();
  const pdf = useArtifactPdf();

  function handleCopyText() {
    text.copy(artifact.contentText);
  }

  function handleCopyLink() {
    link.copy(artifactLink(artifact.id));
  }

  function handleDownload() {
    saveBlob(
      new Blob([artifact.contentText], { type: "text/markdown" }),
      markdownFileName(artifact.title),
    );
  }

  function handleDownloadPdf() {
    pdf.mutate(
      { title: artifact.title, markdown: artifact.contentText },
      { onSuccess: (blob) => saveBlob(blob, pdfFileName(artifact.title)) },
    );
  }

  return (
    <div className="@container flex min-h-12 shrink-0 items-center justify-between gap-2 border-b pr-2 pl-4">
      <ArtifactTitle artifact={artifact} />
      <div className="flex shrink-0 gap-0.5">
        <div
          role="group"
          aria-label={t("artifacts:mode.label")}
          className="mr-1 flex rounded-lg bg-muted p-0.5"
        >
          {MODES.map((item) => (
            <Button
              key={item}
              size="xs"
              variant={mode === item ? "outline" : "ghost"}
              aria-pressed={mode === item}
              onClick={() => onModeChange(item)}
            >
              {t(`artifacts:mode.${item}`)}
            </Button>
          ))}
        </div>
        {variant === "page" ? <ArtifactChats artifactId={artifact.id} /> : null}
        <ArtifactHistory artifact={artifact} onRestored={onRestored} />
        <Button variant="ghost" size="sm" onClick={handleCopyLink}>
          {link.copied ? <CheckIcon aria-hidden /> : <LinkSimpleIcon aria-hidden />}
          <span className="@max-2xl:sr-only">
            {link.copied ? t("common:actions.copied") : t("artifacts:copyLink")}
          </span>
        </Button>
        <Button variant="ghost" size="sm" onClick={handleCopyText}>
          {text.copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          <span className="@max-2xl:sr-only">
            {text.copied ? t("common:actions.copied") : t("common:actions.copy")}
          </span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="sm" disabled={pdf.isPending}>
                {pdf.isPending ? (
                  <SpinnerGapIcon aria-hidden className="animate-spin" />
                ) : (
                  <DownloadSimpleIcon aria-hidden />
                )}
                <span className="@max-2xl:sr-only">{t("common:actions.download")}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-auto min-w-56">
            <DropdownMenuItem onClick={handleDownload}>
              <FileTextIcon />
              Markdown (.md)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleDownloadPdf}>
              <FilePdfIcon />
              {pdf.isError ? t("artifacts:pdfFailed") : "PDF (.pdf)"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {variant === "panel" ? (
          <>
            <Link
              to="/artifacts/$id"
              params={{ id: artifact.id }}
              aria-label={t("artifacts:openPage")}
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <ArrowsOutSimpleIcon aria-hidden />
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("common:actions.close")}
              onClick={onClose}
            >
              <XIcon aria-hidden />
            </Button>
          </>
        ) : null}
        {variant === "page" && artifact.originConversationId ? (
          <Link
            to="/chat"
            search={{ id: artifact.originConversationId }}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <ChatCircleIcon aria-hidden />
            {t("artifacts:showChat")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
