import { CheckCircleIcon, CircleIcon, SpinnerIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { ToolCall } from "@/api/chat/models";
import { DuckWalker } from "@/components/DuckWalker";

interface ToolStatusIconProps {
  status: ToolCall["status"];
  running: boolean;
  walking: boolean;
}

export function ToolStatusIcon({ status, running, walking }: ToolStatusIconProps) {
  if (walking) return <DuckWalker walking className="my-0 size-4" />;
  if (running) return <SpinnerIcon aria-hidden className="size-4 shrink-0 animate-spin" />;
  if (status === "failed") {
    return <WarningCircleIcon aria-hidden className="size-4 shrink-0 text-destructive" />;
  }
  if (status === "done") return <CheckCircleIcon aria-hidden className="size-4 shrink-0" />;
  return <CircleIcon aria-hidden className="size-4 shrink-0" />;
}
