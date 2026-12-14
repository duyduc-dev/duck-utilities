import { PlusIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import { cn } from "@/lib/utils";
import type { JobApi } from "@/api/jobs";
import type { Job } from "@/api/jobs/models";
import { useJobs } from "@/queries/jobs/list";
import { formatDay } from "@/utilities/jobs";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import type { Translate } from "@/i18n/models";

export interface HistoryText {
  detail: string;
  status: string;
}

interface HistoryItemProps {
  job: Job;
  text: HistoryText;
  selected: boolean;
  onOpen: (id: string) => void;
}

function HistoryItem({ job, text, selected, onOpen }: HistoryItemProps) {
  const { t, language } = useT();
  const handleClick = () => onOpen(String(job.id));

  return (
    <li>
      <button
        type="button"
        aria-current={selected}
        onClick={handleClick}
        className={cn(
          "flex w-full flex-col gap-0.5 rounded-lg border border-transparent px-2.5 py-2 text-left hover:bg-muted",
          selected && "border-border bg-muted",
        )}
      >
        <span className="w-full truncate font-medium">{job.fileName}</span>
        <span className="text-muted-foreground">{text.detail}</span>
        <span className="flex w-full flex-wrap justify-between gap-1">
          <span className={cn(job.status === "failed" && "text-destructive")}>{text.status}</span>
          <span className="text-muted-foreground">{formatDay(job.createdAt, t, language)}</span>
        </span>
      </button>
    </li>
  );
}

interface HistoryPanelProps<T extends Job> {
  api: JobApi<T>;
  label: string;
  emptyText: string;
  describe: (job: T, t: Translate) => HistoryText;
  selectedId: string | undefined;
  onNew: () => void;
  onOpen: (id: string) => void;
}

export function HistoryPanel<T extends Job>({
  api,
  label,
  emptyText,
  describe,
  selectedId,
  onNew,
  onOpen,
}: HistoryPanelProps<T>) {
  const { t } = useT();
  const { data: jobs, error, refetch } = useJobs(api);

  return (
    <aside
      aria-label={label}
      className="flex max-h-72 shrink-0 flex-col gap-3 overflow-auto border-b bg-sidebar p-3 text-xs lg:max-h-none lg:w-72 lg:border-r lg:border-b-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-title font-medium">{t("jobs:history.title")}</h2>
        <Button variant="outline" size="sm" onClick={onNew}>
          <PlusIcon aria-hidden />
          {t("jobs:history.new")}
        </Button>
      </div>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-destructive">
          {messageText(error.message, t)}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t("common:actions.tryAgain")}
          </Button>
        </div>
      ) : null}
      {!jobs && !error ? (
        <Skeleton className="h-16 w-full" aria-label={t("jobs:history.loading")} />
      ) : null}
      {jobs?.length === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-6 text-center text-muted-foreground">
          {emptyText}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {jobs?.map((job) => (
          <HistoryItem
            key={job.id}
            job={job}
            text={describe(job, t)}
            selected={String(job.id) === selectedId}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </aside>
  );
}
