import { CheckCircleIcon, SpinnerIcon, WarningCircleIcon, WrenchIcon } from "@phosphor-icons/react";
import type { Job } from "@/api/jobs/models";
import type { ToolCall } from "@/api/chat/models";
import { StepList } from "@/containers/StepList";
import { cn } from "@/lib/utils";

interface ToolCallsProps {
  calls: ToolCall[];
}

const LABELS: Record<string, { running: string; done: string }> = {
  calculator: { running: "Calculating", done: "Calculated" },
  current_time: { running: "Checking the time", done: "Checked the time" },
  translate_pdf: { running: "Translating the PDF", done: "Translated the PDF" },
};

function detail(call: ToolCall): string {
  const { expression, file_name: fileName, timezone } = call.args;
  const value = [expression, fileName, timezone].find((item) => typeof item === "string");
  return typeof value === "string" ? value : "";
}

export function ToolCalls({ calls }: ToolCallsProps) {
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Tools used">
      {calls.map((call) => {
        const labels = LABELS[call.tool] ?? { running: `Using ${call.tool}`, done: `Used ${call.tool}` };
        const text = call.status === "running" ? labels.running : labels.done;
        const extra = detail(call);

        // StepList reads the job's state to tell a running step from an interrupted one
        const job: Job = {
          id: call.id,
          fileName: "",
          sourceLanguage: "",
          status: call.status === "running" ? "running" : call.status === "failed" ? "failed" : "completed",
          steps: call.steps ?? [],
          pageCount: null,
          error: null,
          retryOf: null,
          createdAt: "",
          updatedAt: "",
        };

        return (
          <li
            key={call.id}
            className={cn(
              "flex flex-col rounded-md border bg-muted/40 px-2.5 py-1.5 text-sm text-muted-foreground",
              call.steps?.length ? "w-full max-w-md" : "w-fit max-w-full",
            )}
          >
            <div className="flex items-center gap-2">
              {call.status === "running" ? (
                <SpinnerIcon aria-hidden className="size-4 shrink-0 animate-spin" />
              ) : call.status === "failed" ? (
                <WarningCircleIcon aria-hidden className="size-4 shrink-0 text-destructive" />
              ) : (
                <CheckCircleIcon aria-hidden className="size-4 shrink-0" />
              )}
              <WrenchIcon aria-hidden className="size-4 shrink-0" />
              <span className="shrink-0">{call.status === "failed" ? `${text} failed` : text}</span>
              {extra ? <code className="truncate font-mono text-xs">{extra}</code> : null}
            </div>
            {call.steps?.length ? (
              <div className="mt-1.5 text-foreground">
                <StepList job={job} steps={call.steps} pages={call.pages} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
