import type { ReactNode } from "react";
import { FileTextIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Card, CardContent } from "@duckutils/ui-kit/components/Card";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { ApiError } from "@/lib/http";
import type { JobApi } from "@/api/jobs/models";
import { JobActions, type ActionTexts } from "@/containers/JobView/JobActions";
import type { Job } from "@/api/jobs/models";
import { useJob } from "@/queries/jobs/detail";
import { useT } from "@/i18n";
import type { Translate } from "@/i18n/models";
import { messageText } from "@/utilities/message";

export interface JobDescription {
  subtitle: string;
  badge: string;
  steps: ReactNode;
  actions: ActionTexts;
}

interface JobViewProps<T extends Job> {
  api: JobApi<T>;
  id: string;
  /** Chooses the loading, not-found and "new" texts. */
  noun: "translation" | "conversion";
  describe: (job: T, t: Translate) => JobDescription;
  onNew: () => void;
  onOpen: (id: string) => void;
}

export function JobView<T extends Job>({
  api,
  id,
  noun,
  describe,
  onNew,
  onOpen,
}: JobViewProps<T>) {
  const { t } = useT();
  const { data: job, error, refetch } = useJob(api, id);

  if (!job) {
    if (!error) return <Skeleton className="h-64 w-full" aria-label={t(`jobs:${noun}.loading`)} />;
    const missing = error instanceof ApiError && error.httpStatus === 404;
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span role="alert">
            {missing ? t(`jobs:${noun}.notFound`) : messageText(error.message, t)}
          </span>
          <div className="flex gap-2">
            {missing ? null : (
              <Button variant="outline" onClick={() => void refetch()}>
                {t("common:actions.tryAgain")}
              </Button>
            )}
            <Button onClick={onNew}>{t(`jobs:${noun}.new`)}</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const { subtitle, badge, steps, actions } = describe(job, t);

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
            <FileTextIcon className="size-5" aria-hidden />
          </div>
          <div className="min-w-50 flex-1">
            <div className="text-sm font-medium break-all">{job.fileName}</div>
            <div className="text-muted-foreground">{subtitle}</div>
          </div>
          <span role="status" className="rounded-lg border px-2 py-0.5 font-medium">
            {badge}
          </span>
        </div>
        {steps}
        {error ? (
          <div role="alert" className="text-destructive">
            {t("jobs:statusFailed")} {messageText(error.message, t)}
          </div>
        ) : null}
        <JobActions api={api} job={job} texts={actions} onNew={onNew} onOpen={onOpen} />
      </CardContent>
    </Card>
  );
}
