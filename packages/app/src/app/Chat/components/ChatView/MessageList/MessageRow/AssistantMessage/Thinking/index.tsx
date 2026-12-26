import { useState } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import type { ToolCall } from "@/api/chat/models";
import { DuckWalker } from "@duckutils/ui-kit/components/DuckWalker";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { buildSummary, isThinkingAnimated } from "./service";
import { ThinkingSteps } from "./ThinkingSteps";
import { useT } from "@/i18n";

interface ThinkingProps {
  calls: ToolCall[];
  /** The model's reasoning so far, if it gave any. */
  thinking: string;
  /** The reply is still being written. */
  active: boolean;
  /** Text has started to come: "Thinking" no longer applies when there is nothing else to show. */
  hasContent: boolean;
  /** The duck is shown elsewhere in the reply: none walks here. */
  quiet: boolean;
}

export function Thinking({ calls, thinking, active, hasContent, quiet }: ThinkingProps) {
  const { t } = useT();
  // null: follow the default; a click on the header decides from then on
  const [pinned, setPinned] = useState<boolean | null>(null);

  const hasSteps = calls.some((call) => call.steps?.length);
  const hasReasoning = thinking.length > 0;
  const canOpen = calls.length > 0 || hasReasoning;
  // the reasoning is open while it is the only thing there is to read
  const open = pinned ?? (active && (hasSteps || (hasReasoning && !hasContent)));
  const summary = buildSummary(calls, active, hasContent, t);
  // with the steps open, the duck is on the running step; of several at once, on the first
  const running = active && !quiet ? calls.find((call) => call.status === "running") : undefined;
  const walkingId = open ? running?.id : undefined;
  const animated = !quiet && !walkingId && isThinkingAnimated(calls, active, hasContent);

  return (
    <div className="flex flex-col gap-2 text-muted-foreground">
      <button
        type="button"
        aria-expanded={canOpen ? open : undefined}
        disabled={!canOpen}
        onClick={() => setPinned(!open)}
        className="flex w-fit max-w-full items-center gap-2.5 text-left text-sm font-medium text-foreground transition-colors"
      >
        <DuckWalker walking={animated} />
        <span className="truncate">{summary}</span>
        {canOpen ? (
          <CaretRightIcon
            aria-hidden
            className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
          />
        ) : null}
      </button>
      {open && hasReasoning ? (
        <p className="ml-3 max-h-72 overflow-y-auto border-l-2 border-edge pl-3 text-xs/relaxed whitespace-pre-wrap">
          {thinking}
        </p>
      ) : null}
      {open && calls.length > 0 ? (
        <ThinkingSteps calls={calls} active={active} walkingId={walkingId} />
      ) : null}
    </div>
  );
}
