import { CaretRightIcon } from "@phosphor-icons/react";
import { PlateElement, type PlateElementProps, useEditorRef } from "platejs/react";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

interface ToggleNode {
  open?: boolean;
}

interface SummaryNode {
  level?: 1 | 2 | 3;
}

const SUMMARY_SIZES = {
  1: "text-base font-semibold",
  2: "text-[15px] font-semibold",
  3: "text-title font-semibold",
} as const;

/**
 * A block that hides its content under a title: the first child is the title (`toggle_summary`), the others the
 * content. It is open unless `open` is false. The content is hidden with CSS, so it stays in the document.
 */
export function ToggleElement(props: PlateElementProps) {
  const { t } = useT();
  const editor = useEditorRef();
  const open = (props.element as ToggleNode).open !== false;

  function handleToggle() {
    editor.tf.setNodes({ open: !open }, { at: editor.api.findPath(props.element) });
  }

  return (
    <PlateElement
      {...props}
      className={cn(
        "relative my-1 pl-6",
        // important: list items set their own display
        !open && '[&>[data-slate-node="element"]:not(.toggle-summary)]:hidden!',
      )}
    >
      <span contentEditable={false} className="absolute top-0.5 left-0 select-none">
        <button
          type="button"
          aria-label={open ? t("editor:toggle.close") : t("editor:toggle.open")}
          aria-expanded={open}
          onClick={handleToggle}
          className="flex size-6 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CaretRightIcon
            aria-hidden
            className={cn("size-3.5 transition-transform", open && "rotate-90")}
          />
        </button>
      </span>
      {props.children}
    </PlateElement>
  );
}

/** The title of a toggle; with a `level` it is a toggle heading. */
export function ToggleSummaryElement(props: PlateElementProps) {
  const level = (props.element as SummaryNode).level;

  return (
    <PlateElement
      {...props}
      className={cn("toggle-summary min-h-6 py-0.5", level ? SUMMARY_SIZES[level] : "font-medium")}
    />
  );
}
