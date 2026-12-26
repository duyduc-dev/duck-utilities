import { cn } from "@duckutils/ui-kit/lib/utils";
import { Link } from "@tanstack/react-router";
import {
  ChatCircleIcon,
  CopyIcon,
  LinkSimpleIcon,
  QuestionIcon,
  RulerIcon,
} from "@phosphor-icons/react";
import type { Artifact, PageSettings } from "@/api/artifacts/models";
import { Button, buttonVariants } from "@duckutils/ui-kit/components/Button";
import { useArtifactPdf } from "@/queries/artifacts/pdf";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";
import type { ArtifactMode, ArtifactViewVariant } from "../models";
import { artifactLink, markdownFileName, pdfFileName } from "../service";
import { ArtifactChats } from "./ArtifactChats";
import { ArtifactHistory } from "./ArtifactHistory";
import { ArtifactTitle } from "./ArtifactTitle";
import { CopyButton } from "./CopyButton";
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
  /** Shows the guided tour again. */
  onTour: () => void;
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
  onTour,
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
    <div
      className={cn(
        "@container mx-3 flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-edge pr-1 pl-2 max-sm:flex-wrap max-sm:py-1",
        variant === "page" && "mt-3",
      )}
    >
      <ArtifactTitle artifact={artifact} />
      <div className="flex shrink-0 items-center gap-1 max-sm:ml-auto max-sm:max-w-full max-sm:flex-wrap max-sm:justify-end">
        <ModeToggle mode={mode} onModeChange={onModeChange} />
        {variant === "page" ? <ArtifactChats artifactId={artifact.id} /> : null}
        <ArtifactHistory artifact={artifact} onRestored={onRestored} />
        {mode === "editing" ? (
          <Button
            variant={setupShown ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={setupShown}
            onClick={onToggleSetup}
            data-tour="setup"
          >
            <RulerIcon aria-hidden />
            <span className="@max-2xl:sr-only">{t("artifacts:pageSetup.title")}</span>
          </Button>
        ) : null}
        <CopyButton
          copied={link.copied}
          label={t("artifacts:copyLink")}
          icon={<LinkSimpleIcon aria-hidden />}
          tour="copyLink"
          onClick={handleCopyLink}
        />
        <CopyButton
          copied={text.copied}
          label={t("common:actions.copy")}
          icon={<CopyIcon aria-hidden />}
          tour="copy"
          onClick={handleCopyText}
        />
        <DownloadMenu
          pending={pdf.isPending}
          failed={pdf.isError}
          onDownload={handleDownload}
          onDownloadPdf={handleDownloadPdf}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("artifacts:tour.show")}
          data-tour="help"
          onClick={onTour}
        >
          <QuestionIcon aria-hidden />
        </Button>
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
