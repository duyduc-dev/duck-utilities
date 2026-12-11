import type { ToolCall } from "@/api/chat/models";
import { ThinkingStep } from "./ThinkingStep";

interface ThinkingStepsProps {
  calls: ToolCall[];
  active: boolean;
}

export function ThinkingSteps({ calls, active }: ThinkingStepsProps) {
  return (
    <ul aria-label="Steps" className="ml-1 flex flex-col gap-2 border-l pl-4 text-sm">
      {calls.map((call) => (
        <ThinkingStep key={call.id} call={call} active={active} />
      ))}
    </ul>
  );
}
