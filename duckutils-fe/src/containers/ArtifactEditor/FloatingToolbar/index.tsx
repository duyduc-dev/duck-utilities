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
import { Separator } from "@/components/Separator";
import { TooltipProvider } from "@/components/Tooltip";
import { ToolbarButton } from "./ToolbarButton";
import { ColorButton, ColorPanel } from "./ColorPicker";
import { TurnInto } from "./TurnInto";
import { selectionMarkdown } from "../service";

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
  const { props } = useLinkToolbarButton(useLinkToolbarButtonState());
  return (
    <ToolbarButton
      label="Link"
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
  const editor = useEditorRef();
  const editorId = useEditorId();
  const focusedEditorId = useEventEditorValue("focus");
  const linkOpen = !!usePluginOption({ key: KEYS.link }, "mode");
  const [showColors, setShowColors] = useState(false);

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
          aria-label="Formatting"
          {...props}
          className="absolute z-50 max-w-[80vw] overflow-x-auto rounded-lg bg-popover whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          <div className="flex items-center gap-0.5 p-1">
          {onAskAi ? (
            <>
              <ToolbarButton
                label="Ask AI about this passage"
                size="sm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const text = selectionMarkdown(editor);
                  if (text) onAskAi(text.slice(0, MAX_SELECTION_CHARACTERS));
                }}
              >
                <SparkleIcon aria-hidden />
                Ask AI
              </ToolbarButton>
              <Separator orientation="vertical" className="mx-0.5 h-5" />
            </>
          ) : null}
          <TurnInto />
          <Separator orientation="vertical" className="mx-0.5 h-5" />
          <MarkButton nodeType={KEYS.bold} label="Bold (Ctrl+B)">
            <TextBolderIcon aria-hidden />
          </MarkButton>
          <MarkButton nodeType={KEYS.italic} label="Italic (Ctrl+I)">
            <TextItalicIcon aria-hidden />
          </MarkButton>
          <MarkButton nodeType={KEYS.underline} label="Underline (Ctrl+U)">
            <TextUnderlineIcon aria-hidden />
          </MarkButton>
          <MarkButton nodeType={KEYS.strikethrough} label="Strikethrough (Ctrl+Shift+X)">
            <TextStrikethroughIcon aria-hidden />
          </MarkButton>
          <MarkButton nodeType={KEYS.code} label="Code (Ctrl+E)">
            <CodeSimpleIcon aria-hidden />
          </MarkButton>
          <ToolbarButton
            label="Inline equation"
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
