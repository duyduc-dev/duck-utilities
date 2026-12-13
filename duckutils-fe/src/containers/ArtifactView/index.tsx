import { useState } from "react";
import { ApiError } from "@/lib/http";
import { Skeleton } from "@/components/Skeleton";
import { useArtifact } from "@/queries/artifacts/detail";
import { usePageSettings } from "@/queries/artifacts/page-settings";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { pageSettingsOf } from "@/utilities/pageSettings";
import type { PageSettings } from "@/api/artifacts/models";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { askAboutSelection } from "@/utilities/askAi";
import { ArtifactDocument } from "./ArtifactDocument";
import { ArtifactHeader } from "./ArtifactHeader";
import { AssistantEditBar } from "./AssistantEditBar";
import { Ribbon } from "./Ribbon";
import { HomeTab } from "./HomeTab";
import { LayoutTab } from "./LayoutTab";
import type { ArtifactMode, ArtifactViewVariant, AssistantEdit } from "./models";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface ArtifactViewProps {
  id: string;
  variant: ArtifactViewVariant;
  /** For the panel: closes it. */
  onClose?: () => void;
  /** For the panel: the last change the assistant made, which Undo can take back. */
  assistantEdit?: AssistantEdit | null;
  onAssistantEditDone?: () => void;
}

export function ArtifactView({
  id,
  variant,
  onClose,
  assistantEdit,
  onAssistantEditDone,
}: ArtifactViewProps) {
  const [setupShown, setSetupShown] = useLocalStorage("duckutils-page-setup", false);
  const [mode, setMode] = useState<ArtifactMode>("viewing");
  // the editor starts again from the restored document
  const [undone, setUndone] = useState(0);
  // the open editor draws its commands here
  const [formatElement, setFormatElement] = useState<HTMLDivElement | null>(null);
  const { t } = useT();
  const artifact = useArtifact(id);
  const pageSetup = usePageSettings(id);

  if (artifact.isPending) {
    return (
      <div className="flex-1 p-6">
        <Skeleton className="h-32 w-full" aria-label={t("artifacts:loadingOne")} />
      </div>
    );
  }

  if (artifact.error) {
    const missing = artifact.error instanceof ApiError && artifact.error.httpStatus === 404;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert">
          {missing ? t("artifacts:notFound") : messageText(artifact.error.message, t)}
        </p>
      </div>
    );
  }

  const settings = pageSettingsOf(artifact.data.pageSettings);
  function handleSettingsChange(change: Partial<PageSettings>) {
    pageSetup.change({ ...settings, ...change });
  }

  function handleUndone() {
    setUndone((count) => count + 1);
    onAssistantEditDone?.();
  }

  function handleAskAi(text: string) {
    askAboutSelection({ artifactId: id, text });
  }

  function homeTab(format?: FormatControls) {
    return <HomeTab settings={settings} onSettingsChange={handleSettingsChange} format={format} />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ArtifactHeader
        artifact={artifact.data}
        settings={settings}
        setupShown={setupShown}
        onToggleSetup={() => setSetupShown((shown) => !shown)}
        variant={variant}
        mode={mode}
        onModeChange={setMode}
        onClose={onClose}
        onRestored={() => setUndone((count) => count + 1)}
      />
      <Ribbon
        shown={setupShown}
        failed={pageSetup.failed}
        home={mode === "editing" ? <div ref={setFormatElement} className="contents" /> : homeTab()}
        layout={<LayoutTab settings={settings} onChange={handleSettingsChange} />}
      />
      {assistantEdit &&
      assistantEdit.artifactId === id &&
      artifact.data.version === assistantEdit.versionAfter ? (
        <AssistantEditBar
          artifact={artifact.data}
          edit={assistantEdit}
          onUndone={handleUndone}
          onDismiss={() => onAssistantEditDone?.()}
        />
      ) : null}
      <ArtifactDocument
        artifact={artifact.data}
        settings={settings}
        variant={variant}
        mode={mode}
        editorKey={undone}
        formatSlot={{ element: formatElement, render: homeTab }}
        // only beside a chat is there somewhere to send a selection to
        onAskAi={variant === "panel" ? handleAskAi : undefined}
      />
    </div>
  );
}
