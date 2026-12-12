import { Link } from "@tanstack/react-router";
import {
  ArrowsOutSimpleIcon,
  ChatCircleIcon,
  CheckIcon,
  CopyIcon,
  DownloadSimpleIcon,
  LinkSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { Artifact } from "@/api/artifacts/models";
import { Button, buttonVariants } from "@/components/Button";
import { useCopy } from "@/hooks/useCopy";
import { saveBlob } from "@/utilities/jobs";
import type { ArtifactMode, ArtifactViewVariant } from "../models";
import { MODES } from "../constants";
import { artifactLink, markdownFileName } from "../service";
import { ArtifactChats } from "./ArtifactChats";
import { ArtifactHistory } from "./ArtifactHistory";
import { ArtifactTitle } from "./ArtifactTitle";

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
  const text = useCopy();
  const link = useCopy();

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

  return (
    <div className="@container flex min-h-12 shrink-0 items-center justify-between gap-2 border-b pr-2 pl-4">
      <ArtifactTitle artifact={artifact} />
      <div className="flex shrink-0 gap-0.5">
        <div role="group" aria-label="Mode" className="mr-1 flex rounded-lg bg-muted p-0.5">
          {MODES.map((item) => (
            <Button
              key={item.value}
              size="xs"
              variant={mode === item.value ? "outline" : "ghost"}
              aria-pressed={mode === item.value}
              onClick={() => onModeChange(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        {variant === "page" ? <ArtifactChats artifactId={artifact.id} /> : null}
        <ArtifactHistory artifact={artifact} onRestored={onRestored} />
        <Button variant="ghost" size="sm" onClick={handleCopyLink}>
          {link.copied ? <CheckIcon aria-hidden /> : <LinkSimpleIcon aria-hidden />}
          <span className="@max-2xl:sr-only">{link.copied ? "Copied" : "Copy link"}</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={handleCopyText}>
          {text.copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          <span className="@max-2xl:sr-only">{text.copied ? "Copied" : "Copy"}</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={handleDownload}>
          <DownloadSimpleIcon aria-hidden />
          <span className="@max-2xl:sr-only">Download</span>
        </Button>
        {variant === "panel" ? (
          <>
            <Link
              to="/artifacts/$id"
              params={{ id: artifact.id }}
              aria-label="Open full page"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <ArrowsOutSimpleIcon aria-hidden />
            </Link>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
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
            Show chat
          </Link>
        ) : null}
      </div>
    </div>
  );
}
