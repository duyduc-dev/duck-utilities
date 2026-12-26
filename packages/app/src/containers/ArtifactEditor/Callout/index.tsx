import { PlateElement, type PlateElementProps, useEditorRef, useReadOnly } from "platejs/react";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { CALLOUT_ORDER, CALLOUT_VARIANTS, DEFAULT_CALLOUT_VARIANT } from "./constants";
import type { CalloutVariant } from "./models";
import { useT } from "@/i18n";

interface CalloutNode {
  variant?: CalloutVariant;
}

/** A highlighted box with an icon, like Notion's callout. Clicking the icon goes to the next kind. */
export function CalloutElement(props: PlateElementProps) {
  const { t } = useT();
  const editor = useEditorRef();
  const readOnly = useReadOnly();
  const stored = (props.element as CalloutNode).variant;
  const variant: CalloutVariant =
    stored && stored in CALLOUT_VARIANTS ? stored : DEFAULT_CALLOUT_VARIANT;
  const { icon, tone } = CALLOUT_VARIANTS[variant];

  function handleNext() {
    const next = CALLOUT_ORDER[(CALLOUT_ORDER.indexOf(variant) + 1) % CALLOUT_ORDER.length];
    editor.tf.setNodes({ variant: next }, { at: editor.api.findPath(props.element) });
  }

  return (
    <PlateElement {...props} className={cn("my-2 flex gap-2 rounded-lg p-3", tone)}>
      <span contentEditable={false} className="select-none">
        <button
          type="button"
          aria-label={t("editor:callout.change", { kind: t(`editor:callout.${variant}`) })}
          disabled={readOnly}
          onClick={handleNext}
          className="size-6 rounded-md text-base leading-6 outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
        >
          {icon}
        </button>
      </span>
      <div className="min-w-0 flex-1">{props.children}</div>
    </PlateElement>
  );
}
