import { CheckCircleIcon, CircleIcon, SpinnerIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { ToolCall } from "@/api/chat/models";

interface ToolStatusIconProps {
  status: ToolCall["status"];
  running: boolean;
}

export function ToolStatusIcon({ status, running }: ToolStatusIconProps) {
  if (running) return <SpinnerIcon aria-hidden className="size-4 shrink-0 animate-spin" />;
  if (status === "failed") {
    return <WarningCircleIcon aria-hidden className="size-4 shrink-0 text-destructive" />;
  }
  if (status === "done") return <CheckCircleIcon aria-hidden className="size-4 shrink-0" />;
  return <CircleIcon aria-hidden className="size-4 shrink-0" />;
}
