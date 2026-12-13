import type { ToolCall } from "@/api/chat/models";
import { ThinkingStep } from "./ThinkingStep";
import { useT } from "@/i18n";

interface ThinkingStepsProps {
  calls: ToolCall[];
  active: boolean;
}

export function ThinkingSteps({ calls, active }: ThinkingStepsProps) {
  const { t } = useT();
  return (
    <ul
      aria-label={t("chat:thinking.steps")}
      className="ml-1 flex flex-col gap-2 border-l pl-4 text-sm"
    >
      {calls.map((call) => (
        <ThinkingStep key={call.id} call={call} active={active} />
      ))}
    </ul>
  );
}
