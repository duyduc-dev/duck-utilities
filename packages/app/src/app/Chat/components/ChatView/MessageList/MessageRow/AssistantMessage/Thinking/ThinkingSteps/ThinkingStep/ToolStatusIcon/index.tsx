import { WarningCircleIcon } from "@phosphor-icons/react";
import type { ToolCall } from "@/api/chat/models";
import { DuckWalker } from "@duckutils/ui-kit/components/DuckWalker";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface ToolStatusIconProps {
  status: ToolCall["status"];
  running: boolean;
  walking: boolean;
}

/**
 * The mark of a step, sitting on the line the steps hang from: a green ring when done, an ink one while it runs,
 * a faint one while it waits; a failure keeps its warning icon, so the state is never only a colour.
 */
export function ToolStatusIcon({ status, running, walking }: ToolStatusIconProps) {
  let mark = (
    <span
      className={cn(
        "block size-[9px] rounded-full border-2",
        status === "done" && !running && "border-success",
        running && "border-ink motion-safe:animate-pulse",
        status === "running" && !running && "border-muted-foreground/60",
      )}
    />
  );
  if (walking) mark = <DuckWalker walking className="my-0 size-4" />;
  else if (status === "failed")
    mark = <WarningCircleIcon aria-hidden className="size-4 text-destructive" />;

  return (
    <span className="absolute top-2.5 -left-[13px] flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background py-0.5">
      {mark}
    </span>
  );
}
