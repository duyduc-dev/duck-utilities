import type { ToolCall } from "@/api/chat/models";
import { StepList } from "@/containers/StepList";
import { waitedStep } from "@/containers/StepList/service";
import {
  buildToolJob,
  detailOf,
  labelOf,
} from "@/app/Chat/components/MessageList/MessageRow/AssistantMessage/Thinking/service";
import { TOOL_ICONS } from "@/app/Chat/components/MessageList/MessageRow/AssistantMessage/Thinking/constants";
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

  return (
    <li className="flex flex-col gap-1">
      {/* the detail moves under the label when too little room is left beside it */}
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="flex min-w-0 items-center gap-2">
          {/* a call with steps of its own hands the duck down to the step running now */}
          <ToolStatusIcon
            status={call.status}
            running={running}
            walking={walking && waitedStep(job, call.steps ?? []) === -1}
          />
          {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
          <span className="min-w-0">
            {labelOf(call, running, t)}
            {call.status === "failed" ? ` ${t("chat:thinking.failed")}` : ""}
          </span>
        </span>
        {extra ? (
          <code className="min-w-0 flex-1 basis-40 truncate font-mono text-xs">{extra}</code>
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
