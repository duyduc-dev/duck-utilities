import type { ToolCall } from "@/api/chat/models";
import { ThinkingStep } from "./ThinkingStep";
import { useT } from "@/i18n";

interface ThinkingStepsProps {
  calls: ToolCall[];
  active: boolean;
  /** The call the duck walks on. */
  walkingId: string | undefined;
}

export function ThinkingSteps({ calls, active, walkingId }: ThinkingStepsProps) {
  const { t } = useT();
  return (
    <ul
      aria-label={t("chat:thinking.steps")}
      className="ml-3 flex flex-col border-l-2 border-edge pl-3 text-sm"
    >
      {calls.map((call) => (
        <ThinkingStep key={call.id} call={call} active={active} walking={call.id === walkingId} />
      ))}
    </ul>
  );
}
