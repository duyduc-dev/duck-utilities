import type { ToolCall } from "@/api/chat/models";
import { StepList } from "@/containers/StepList";
import { waitedStep } from "@/containers/StepList/service";
import {
  buildToolJob,
  detailOf,
  labelOf,
  wasTakenOver,
} from "@/app/Chat/components/ChatView/MessageList/MessageRow/AssistantMessage/Thinking/service";
import { TOOL_ICONS } from "@/app/Chat/components/ChatView/MessageList/MessageRow/AssistantMessage/Thinking/constants";
import { ToolStatusIcon } from "./ToolStatusIcon";
import { useT } from "@/i18n";

interface ThinkingStepProps {
  call: ToolCall;
  active: boolean;
  walking: boolean;
}

export function ThinkingStep({ call, active, walking }: ThinkingStepProps) {
  const { t } = useT();
  const running = active && call.status === "running";
  const extra = detailOf(call);
  const job = buildToolJob(call, running);
  const Icon = TOOL_ICONS[call.tool];
  const tookOver = wasTakenOver(call);

  return (
    <li className="relative flex min-h-[30px] flex-col justify-center gap-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[180ms]">
      {/* the detail moves under the label when too little room is left beside it */}
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="flex min-w-0 items-center gap-2">
          {/* a call with steps of its own hands the duck down to the step running now */}
          <ToolStatusIcon
            status={tookOver ? "running" : call.status}
            running={running}
            walking={walking && waitedStep(job, call.steps ?? []) === -1}
          />
          {Icon ? <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
          <span className="min-w-0">
            {labelOf(call, running, t)}
            {tookOver
              ? ` · ${t("chat:thinking.tookOver")}`
              : call.status === "failed"
                ? ` ${t("chat:thinking.failed")}`
                : ""}
          </span>
        </span>
        {extra ? (
          <code className="min-w-0 flex-1 basis-40 truncate font-mono text-xs text-muted-foreground">
            {extra}
          </code>
        ) : null}
      </div>
      {call.steps?.length ? (
        <div className="max-w-md text-foreground">
          <StepList job={job} steps={call.steps} pages={call.pages} walks={walking} />
        </div>
      ) : null}
    </li>
  );
}
