import { memo } from "react";
import { DotsSixVerticalIcon, PlusIcon } from "@phosphor-icons/react";
import { useDraggable, useDropLine } from "@platejs/dnd";
import { KEYS } from "platejs";
import {
  type PlateElementProps,
  type RenderNodeWrapper,
  useComposedRef,
  useEditorRef,
  useElement,
} from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

const SLASH_TRIGGER = "/";

function DropLine() {
  const { dropLine } = useDropLine();
  if (!dropLine) return null;

  return (
    <div
      contentEditable={false}
      className={cn(
        "absolute inset-x-0 z-50 h-0.5 bg-primary/50",
        dropLine === "top" ? "-top-px" : "-bottom-px",
      )}
    />
  );
}

const AddBlockButton = memo(function AddBlockButton() {
  const editor = useEditorRef();
  const element = useElement();
  const { t } = useT();

  // a new empty paragraph under the block with "/" typed in it opens the block menu
  function handleAdd() {
    const path = editor.api.findPath(element);
    if (!path) return;
    const next = [path[0] + 1];
    editor.tf.insertNodes(editor.api.create.block({ type: KEYS.p }), { at: next, select: true });
    editor.tf.focus({ at: editor.api.start(next) });
    editor.tf.insertText(SLASH_TRIGGER);
  }

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={t("editor:block.add")}
      className="text-muted-foreground"
      onMouseDown={(event) => event.preventDefault()}
      onClick={handleAdd}
    >
      <PlusIcon aria-hidden />
    </Button>
  );
});

function Draggable({ children, element }: PlateElementProps) {
  const { t } = useT();
  const { isDragging, nodeRef, previewRef, handleRef } = useDraggable({ element });

  return (
    <div className={cn("group relative", isDragging && "opacity-50")}>
      <div
        contentEditable={false}
        className="absolute top-0 left-0 z-50 flex h-7 -translate-x-full items-center pr-1 opacity-0 transition-opacity group-hover:opacity-100"
      >
        <AddBlockButton />
        <Button
          ref={handleRef}
          variant="ghost"
          size="icon-xs"
          aria-label={t("editor:block.drag")}
          className="cursor-grab text-muted-foreground active:cursor-grabbing"
        >
          <DotsSixVerticalIcon aria-hidden />
        </Button>
      </div>
      <div ref={useComposedRef(nodeRef, previewRef)} className="flow-root">
        {children}
        <DropLine />
      </div>
    </div>
  );
}

/** Wraps the blocks of the top level, so that each gets its drag handle and "+". */
export const BlockDraggable: RenderNodeWrapper = ({ editor, path }) => {
  if (editor.dom.readOnly || path.length !== 1) return;
  return (props) => <Draggable {...props} />;
};
