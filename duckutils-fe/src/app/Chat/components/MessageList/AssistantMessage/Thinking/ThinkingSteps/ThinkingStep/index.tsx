import type { ToolCall } from "@/api/chat/models";
import { StepList } from "@/containers/StepList";
import {
  buildToolJob,
  detailOf,
  labelOf,
} from "@/app/Chat/components/MessageList/AssistantMessage/Thinking/service";
import { ToolStatusIcon } from "./ToolStatusIcon";

interface ThinkingStepProps {
  call: ToolCall;
  active: boolean;
}

export function ThinkingStep({ call, active }: ThinkingStepProps) {
  const running = active && call.status === "running";
  const extra = detailOf(call);
  const job = buildToolJob(call, running);

  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <ToolStatusIcon status={call.status} running={running} />
        <span className="shrink-0">
          {labelOf(call, running)}
          {call.status === "failed" ? " failed" : ""}
        </span>
        {extra ? <code className="truncate font-mono text-xs">{extra}</code> : null}
      </div>
      {call.steps?.length ? (
        <div className="max-w-md text-foreground">
          <StepList job={job} steps={call.steps} pages={call.pages} />
        </div>
      ) : null}
    </li>
  );
}
