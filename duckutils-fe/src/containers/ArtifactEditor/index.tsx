import { useEffect, useRef, useState, type RefObject } from "react";
import "katex/dist/katex.min.css";
import { Plate, PlateContainer, PlateContent, usePlateEditor } from "platejs/react";
import { editorPlugins } from "./constants";
import { FloatingToolbar } from "./FloatingToolbar";
import type { EditorControls, EditorDocument, EditorSource } from "./models";
import { Outline } from "./Outline";
import { ImageUploadContext, useImageUploads } from "./Image/upload";
import { initialValue, isSlashOpen, outlineOf, SAVE_DELAY_MS, toDocument } from "./service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface ArtifactEditorProps {
  source: EditorSource;
  /** Where the save stands, shown next to the outline. */
  status?: string;
  /** Called once the user stops typing, and when the editor closes with changes not yet handed over. */
  onChange: (document: EditorDocument) => void;
  /** Filled while the editor is open, so the screen can save what is typed before something else needs it. */
  controlsRef?: RefObject<EditorControls | null>;
  /** Shows "Ask AI" over a selection; called with the selected passage as Markdown. */
  onAskAi?: (text: string) => void;
  /** The document being edited: images are uploaded to it. Without it no image can be added. */
  artifactId?: string;
}

export function ArtifactEditor({
  source,
  status,
  onChange,
  controlsRef,
  onAskAi,
  artifactId,
}: ArtifactEditorProps) {
  const { t } = useT();
  const editor = usePlateEditor({
    plugins: editorPlugins,
    value: (instance) => initialValue(instance, source),
  });
  const { uploader, message } = useImageUploads(editor, artifactId);
  const [outline, setOutline] = useState(() => outlineOf(editor.children));

  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      flush: () => {
        if (!dirty.current || isSlashOpen(editor)) return;
        window.clearTimeout(timer.current);
        dirty.current = false;
        onChangeRef.current(toDocument(editor));
      },
      isDirty: () => dirty.current,
    };
    return () => {
      controlsRef.current = null;
    };
  }, [editor, controlsRef]);

  // changes made in the last moments before the editor closes are handed over as well
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (dirty.current) onChangeRef.current(toDocument(editor));
    },
    [editor],
  );

  function handleChange() {
    dirty.current = true;
    setOutline(outlineOf(editor.children));
    window.clearTimeout(timer.current);
    if (isSlashOpen(editor)) return;
    timer.current = window.setTimeout(() => {
      dirty.current = false;
      onChangeRef.current(toDocument(editor));
    }, SAVE_DELAY_MS);
  }

  // an image pasted or dropped into the document is uploaded and put where it was dropped
  function handleFiles(event: ClipboardEvent | DragEvent, files: FileList | null) {
    const images = [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
    if (images.length === 0 || !uploader) return;
    event.preventDefault();
    void uploader.insertFiles(images);
  }

  return (
    <ImageUploadContext value={uploader}>
      <Plate editor={editor} onValueChange={handleChange}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-(--surface) px-2 py-1">
          <Outline items={outline} />
          <span role="status" className="pr-2 text-xs text-muted-foreground">
            {message ? messageText(message, t) : status}
          </span>
        </div>
        <PlateContainer className="relative w-full cursor-text select-text focus-visible:outline-none">
          <PlateContent
            disableDefaultStyles
            aria-label={t("editor:document")}
            placeholder={t("editor:placeholder")}
            onPaste={(event) => handleFiles(event.nativeEvent, event.clipboardData.files)}
            onDrop={(event) => handleFiles(event.nativeEvent, event.dataTransfer.files)}
            className="min-h-80 w-full px-12 pt-4 pb-40 text-[13px] leading-relaxed break-words whitespace-break-spaces outline-none data-[slate-placeholder]:text-muted-foreground [&_[data-slate-placeholder]]:text-muted-foreground [&_[data-slate-placeholder]]:opacity-100!"
          />
          <FloatingToolbar onAskAi={onAskAi} />
        </PlateContainer>
      </Plate>
    </ImageUploadContext>
  );
}
