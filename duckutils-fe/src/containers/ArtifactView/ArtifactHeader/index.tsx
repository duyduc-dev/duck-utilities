import { Link } from "@tanstack/react-router";
import {
  ChatCircleIcon,
  CheckIcon,
  CopyIcon,
  LinkSimpleIcon,
  RulerIcon,
} from "@phosphor-icons/react";
import type { Artifact, PageSettings } from "@/api/artifacts/models";
import { Button, buttonVariants } from "@/components/Button";
import { useArtifactPdf } from "@/queries/artifacts/pdf";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";
import type { ArtifactMode, ArtifactViewVariant } from "../models";
import { artifactLink, markdownFileName, pdfFileName } from "../service";
import { ArtifactChats } from "./ArtifactChats";
import { ArtifactHistory } from "./ArtifactHistory";
import { ArtifactTitle } from "./ArtifactTitle";
import { useT } from "@/i18n";
import { DownloadMenu } from "./DownloadMenu";
import { ModeToggle } from "./ModeToggle";
import { PanelActions } from "./PanelActions";

interface ArtifactHeaderProps {
  artifact: Artifact;
  settings: PageSettings;
  setupShown: boolean;
  onToggleSetup: () => void;
  variant: ArtifactViewVariant;
  mode: ArtifactMode;
  onModeChange: (mode: ArtifactMode) => void;
  onClose?: () => void;
  /** The document went back to an earlier version. */
  onRestored: () => void;
}

export function ArtifactHeader({
  artifact,
  settings,
  setupShown,
  onToggleSetup,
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
      { title: artifact.title, markdown: artifact.contentText, settings },
      { onSuccess: (blob) => saveBlob(blob, pdfFileName(artifact.title)) },
    );
  }

  return (
    <div className="@container flex min-h-12 shrink-0 items-center justify-between gap-2 border-b pr-2 pl-4 max-sm:flex-wrap max-sm:py-1">
      <ArtifactTitle artifact={artifact} />
      <div className="flex shrink-0 gap-0.5 max-sm:ml-auto max-sm:max-w-full max-sm:flex-wrap max-sm:justify-end">
        <ModeToggle mode={mode} onModeChange={onModeChange} />
        {variant === "page" ? <ArtifactChats artifactId={artifact.id} /> : null}
        <ArtifactHistory artifact={artifact} onRestored={onRestored} />
        <Button
          variant={setupShown ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={setupShown}
          onClick={onToggleSetup}
        >
          <RulerIcon aria-hidden />
          <span className="@max-2xl:sr-only">{t("artifacts:pageSetup.title")}</span>
        </Button>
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
        <DownloadMenu
          pending={pdf.isPending}
          failed={pdf.isError}
          onDownload={handleDownload}
          onDownloadPdf={handleDownloadPdf}
        />
        {variant === "panel" ? <PanelActions artifactId={artifact.id} onClose={onClose} /> : null}
        {variant === "page" && artifact.originConversationId ? (
          <Link
            to="/chat"
            search={{ id: artifact.originConversationId }}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <ChatCircleIcon aria-hidden />
            <span className="@max-2xl:sr-only">{t("artifacts:showChat")}</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
