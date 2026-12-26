import {
  CodeSimpleIcon,
  LinkSimpleIcon,
  RadicalIcon,
  SparkleIcon,
  TextBolderIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react";
import { flip, offset, useFloatingToolbar, useFloatingToolbarState } from "@platejs/floating";
import { useState } from "react";
import { useLinkToolbarButton, useLinkToolbarButtonState } from "@platejs/link/react";
import { insertInlineEquation } from "@platejs/math";
import { KEYS } from "platejs";
import {
  useEditorId,
  useEditorRef,
  useEventEditorValue,
  useMarkToolbarButton,
  useMarkToolbarButtonState,
  usePluginOption,
} from "platejs/react";
import { Separator } from "@duckutils/ui-kit/components/Separator";
import { TooltipProvider } from "@duckutils/ui-kit/components/Tooltip";
import { ToolbarButton } from "@/containers/ToolbarButton";
import { ColorButton, ColorPanel } from "./ColorPicker";
import { TurnInto } from "./TurnInto";
import { selectionMarkdown } from "../service";
import { useT } from "@/i18n";

/** The backend takes at most 20000 characters of a selection. */
const MAX_SELECTION_CHARACTERS = 20_000;

function MarkButton({
  nodeType,
  label,
  children,
}: {
  nodeType: string;
  label: string;
  children: React.ReactNode;
}) {
  const { props } = useMarkToolbarButton(useMarkToolbarButtonState({ nodeType }));
  return (
    <ToolbarButton
      label={label}
      pressed={props.pressed}
      onClick={props.onClick}
      onMouseDown={props.onMouseDown}
    >
      {children}
    </ToolbarButton>
  );
}

function LinkButton() {
  const { t } = useT();
  const { props } = useLinkToolbarButton(useLinkToolbarButtonState());
  return (
    <ToolbarButton
      label={t("editor:format.link")}
      pressed={props.pressed}
      onClick={props.onClick}
      onMouseDown={props.onMouseDown}
    >
      <LinkSimpleIcon aria-hidden />
    </ToolbarButton>
  );
}

interface FloatingToolbarProps {
  /** Shows "Ask AI"; called with the selected passage as Markdown. */
  onAskAi?: (text: string) => void;
}

/** Shows over the selected text, like Notion's. It is hidden while the link box is open. */
export function FloatingToolbar({ onAskAi }: FloatingToolbarProps) {
  const { t } = useT();
  const editor = useEditorRef();
  const editorId = useEditorId();
  const focusedEditorId = useEventEditorValue("focus");
  const linkOpen = !!usePluginOption({ key: KEYS.link }, "mode");
  const [showColors, setShowColors] = useState(false);

  function handleAskAi() {
    const text = selectionMarkdown(editor);
    if (text) onAskAi?.(text.slice(0, MAX_SELECTION_CHARACTERS));
  }

  const state = useFloatingToolbarState({
    editorId,
    focusedEditorId,
    hideToolbar: linkOpen,
    floatingOptions: {
      middleware: [
        offset(12),
        flip({
          fallbackPlacements: ["top-start", "top-end", "bottom-start", "bottom-end"],
          padding: 12,
        }),
      ],
      placement: "top",
    },
  });
  const { clickOutsideRef, hidden, props, ref } = useFloatingToolbar(state);

  if (hidden) return null;

  return (
    <div ref={clickOutsideRef}>
      <TooltipProvider>
        <div
          ref={ref}
          role="toolbar"
          aria-label={t("editor:format.toolbar")}
          {...props}
          className="absolute z-50 max-w-[80vw] overflow-x-auto rounded-lg bg-popover whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          <div className="flex items-center gap-0.5 p-1">
            {onAskAi ? (
              <>
                <ToolbarButton
                  label={t("editor:format.askAbout")}
                  size="sm"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={handleAskAi}
                >
                  <SparkleIcon aria-hidden />
                  {t("editor:format.askAi")}
                </ToolbarButton>
                <Separator orientation="vertical" className="mx-0.5 h-5" />
              </>
            ) : null}
            <TurnInto />
            <Separator orientation="vertical" className="mx-0.5 h-5" />
            <MarkButton nodeType={KEYS.bold} label={`${t("editor:format.bold")} (Ctrl+B)`}>
              <TextBolderIcon aria-hidden />
            </MarkButton>
            <MarkButton nodeType={KEYS.italic} label={`${t("editor:format.italic")} (Ctrl+I)`}>
              <TextItalicIcon aria-hidden />
            </MarkButton>
            <MarkButton
              nodeType={KEYS.underline}
              label={`${t("editor:format.underline")} (Ctrl+U)`}
            >
              <TextUnderlineIcon aria-hidden />
            </MarkButton>
            <MarkButton
              nodeType={KEYS.strikethrough}
              label={`${t("editor:format.strikethrough")} (Ctrl+Shift+X)`}
            >
              <TextStrikethroughIcon aria-hidden />
            </MarkButton>
            <MarkButton nodeType={KEYS.code} label={`${t("editor:format.code")} (Ctrl+E)`}>
              <CodeSimpleIcon aria-hidden />
            </MarkButton>
            <ToolbarButton
              label={t("editor:blocks.inline_equation")}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertInlineEquation(editor, "", { select: true })}
            >
              <RadicalIcon aria-hidden />
            </ToolbarButton>
            <LinkButton />
            <ColorButton open={showColors} onToggle={() => setShowColors((current) => !current)} />
          </div>
          {showColors ? <ColorPanel /> : null}
        </div>
      </TooltipProvider>
    </div>
  );
}
