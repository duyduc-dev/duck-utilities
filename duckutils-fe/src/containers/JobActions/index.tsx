import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { cn } from "@/lib/utils";
import type { JobApi } from "@/api/jobs";
import type { Job } from "@/api/jobs/models";
import { useCancelJob } from "@/queries/jobs/cancel";
import { useDownloadJob } from "@/queries/jobs/download";
import { useRetryJob } from "@/queries/jobs/retry";

/** The wording that differs between tools. */
export interface ActionTexts {
  runningNote: string;
  completedSummary: string;
  anotherLabel: string;
  downloadLabel: string;
  failedTitle: string;
  cancelledTitle: string;
  /** Added under the title of a failed or cancelled job. */
  keptNote: string;
  retryLabel: string;
}

interface ActionsProps<T extends Job> {
  api: JobApi<T>;
  job: T;
  texts: ActionTexts;
  onNew: () => void;
  onOpen: (id: string) => void;
}

interface ActionErrorProps {
  error: Error | null;
}

function ActionError({ error }: ActionErrorProps) {
  if (!error) return null;
  return (
    <div role="alert" className="text-destructive">
      {error.message}
    </div>
  );
}

function RunningActions<T extends Job>({ api, job, texts }: ActionsProps<T>) {
  const cancel = useCancelJob(api);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0 flex-1 basis-60 text-muted-foreground">{texts.runningNote}</span>
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate(job.id)}
        >
          Cancel
        </Button>
      </div>
      <ActionError error={cancel.error} />
    </>
  );
}

function CompletedActions<T extends Job>({ api, job, texts, onNew }: ActionsProps<T>) {
  const download = useDownloadJob(api);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{texts.completedSummary}</span>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="px-4" onClick={onNew}>
            {texts.anotherLabel}
          </Button>
          <Button
            size="lg"
            className="px-4"
            disabled={download.isPending}
            onClick={() => download.mutate(job)}
          >
            <DownloadSimpleIcon aria-hidden />
            {texts.downloadLabel}
          </Button>
        </div>
      </div>
      <ActionError error={download.error} />
    </>
  );
}

/** For failed and cancelled jobs, the two that can be retried. */
function StoppedActions<T extends Job>({ api, job, texts, onNew, onOpen }: ActionsProps<T>) {
  const retry = useRetryJob(api);
  const failed = job.status === "failed";

  const handleRetry = () => retry.mutate(job.id, { onSuccess: (next) => onOpen(String(next.id)) });

  return (
    <>
      <div
        role={failed ? "alert" : undefined}
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3",
          failed && "border-destructive",
        )}
      >
        <div className="min-w-0">
          <div className="font-semibold">{failed ? texts.failedTitle : texts.cancelledTitle}</div>
          <div className="break-words text-muted-foreground">
            {failed ? `${job.error ?? "Something went wrong."} ` : ""}
            {texts.keptNote}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="px-4" onClick={onNew}>
            Start over
          </Button>
          <Button size="lg" className="px-4" disabled={retry.isPending} onClick={handleRetry}>
            {texts.retryLabel}
          </Button>
        </div>
      </div>
      <ActionError error={retry.error} />
    </>
  );
}

export function JobActions<T extends Job>(props: ActionsProps<T>) {
  const { status } = props.job;
  if (status === "queued" || status === "running") return <RunningActions {...props} />;
  if (status === "completed") return <CompletedActions {...props} />;
  return <StoppedActions {...props} />;
}
