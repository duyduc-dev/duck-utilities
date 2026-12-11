import { useState } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import type { ToolCall } from "@/api/chat/models";
import { cn } from "@/lib/utils";
import { Dots } from "./Dots";
import { buildSummary, isThinkingAnimated } from "./service";
import { ThinkingSteps } from "./ThinkingSteps";

interface ThinkingProps {
  calls: ToolCall[];
  /** The reply is still being written. */
  active: boolean;
  /** Text has started to come: "Thinking" no longer applies when there is nothing else to show. */
  hasContent: boolean;
}

export function Thinking({ calls, active, hasContent }: ThinkingProps) {
  // null: follow the default; a click on the header decides from then on
  const [pinned, setPinned] = useState<boolean | null>(null);

  const hasSteps = calls.some((call) => call.steps?.length);
  const canOpen = calls.length > 0;
  const open = pinned ?? (active && hasSteps);
  const summary = buildSummary(calls, active, hasContent);
  const animated = isThinkingAnimated(calls, active, hasContent);

  return (
    <div className="flex flex-col gap-2 text-muted-foreground">
      <button
        type="button"
        aria-expanded={canOpen ? open : undefined}
        disabled={!canOpen}
        onClick={() => setPinned(!open)}
        className="flex w-fit max-w-full items-center gap-2.5 text-left transition-colors enabled:hover:text-foreground"
      >
        <Dots active={animated} />
        <span className="truncate">{summary}</span>
        {canOpen ? (
          <CaretRightIcon
            aria-hidden
            className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
          />
        ) : null}
      </button>
      {open ? <ThinkingSteps calls={calls} active={active} /> : null}
    </div>
  );
}
