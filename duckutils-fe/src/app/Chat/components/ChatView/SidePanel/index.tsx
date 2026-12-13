import type { PanelFile } from "@/app/Chat/models";
import { ArtifactPicker } from "@/containers/ArtifactPicker";
import { ArtifactView } from "@/containers/ArtifactView";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import { FilePanel } from "./FilePanel";

interface SidePanelProps {
  chatId: string | undefined;
  /** The list to choose a document from is open. */
  picking: boolean;
  artifactId: string | undefined;
  codeFile: PanelFile | null;
  assistantEdit: AssistantEdit | null;
  onAssistantEditDone: () => void;
  onPickArtifact: (id: string) => void;
  onClosePicker: () => void;
  onClose: () => void;
}

/** One thing at a time: the list of documents, a document (from the URL) or a code block. */
export function SidePanel({
  chatId,
  picking,
  artifactId,
  codeFile,
  assistantEdit,
  onAssistantEditDone,
  onPickArtifact,
  onClosePicker,
  onClose,
}: SidePanelProps) {
  if (picking) {
    return <ArtifactPicker chatId={chatId} onPick={onPickArtifact} onClose={onClosePicker} />;
  }
  if (artifactId) {
    return (
      <ArtifactView
        id={artifactId}
        variant="panel"
        onClose={onClose}
        assistantEdit={assistantEdit}
        onAssistantEditDone={onAssistantEditDone}
      />
    );
  }
  return codeFile ? <FilePanel file={codeFile} onClose={onClose} /> : null;
}
