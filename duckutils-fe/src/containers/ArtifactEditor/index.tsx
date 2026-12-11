import { useEffect, useRef, useState } from "react";
import "katex/dist/katex.min.css";
import { SlashInputPlugin } from "@platejs/slash-command/react";
import { Plate, PlateContainer, PlateContent, usePlateEditor } from "platejs/react";
import { Separator } from "@/components/Separator";
import { editorPlugins } from "./constants";
import { FloatingToolbar } from "./FloatingToolbar";
import type { EditorDocument, EditorSource } from "./models";
import { Outline } from "./Outline";
import { initialValue, outlineOf, SAVE_DELAY_MS, toDocument } from "./service";

interface ArtifactEditorProps {
  source: EditorSource;
  /** Where the save stands, shown next to the outline. */
  status?: string;
  /** Called once the user stops typing, and when the editor closes with changes not yet handed over. */
  onChange: (document: EditorDocument) => void;
}

export function ArtifactEditor({ source, status, onChange }: ArtifactEditorProps) {
  const editor = usePlateEditor({
    plugins: editorPlugins,
    value: (instance) => initialValue(instance, source),
  });
  const [outline, setOutline] = useState(() => outlineOf(editor.children));

  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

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
    // the open block menu is a temporary node of the document: it is saved once it has closed
    if (editor.api.some({ match: { type: editor.getType(SlashInputPlugin.key) } })) {
      window.clearTimeout(timer.current);
      return;
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      dirty.current = false;
      onChangeRef.current(toDocument(editor));
    }, SAVE_DELAY_MS);
  }

  return (
    <Plate editor={editor} onValueChange={handleChange}>
      <div className="flex items-center justify-between px-2 py-1">
        <Outline items={outline} />
        <span role="status" className="pr-2 text-xs text-muted-foreground">
          {status}
        </span>
      </div>
      <Separator />
      <PlateContainer className="relative w-full cursor-text select-text focus-visible:outline-none">
        <PlateContent
          disableDefaultStyles
          aria-label="Document"
          placeholder="Type '/' for blocks"
          className="min-h-80 w-full px-12 pt-4 pb-40 text-sm leading-relaxed break-words whitespace-break-spaces outline-none data-[slate-placeholder]:text-muted-foreground [&_[data-slate-placeholder]]:text-muted-foreground [&_[data-slate-placeholder]]:opacity-100!"
        />
        <FloatingToolbar />
      </PlateContainer>
    </Plate>
  );
}
