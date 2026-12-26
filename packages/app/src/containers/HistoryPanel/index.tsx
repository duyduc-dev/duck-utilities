import { PlusIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { JobApi } from "@/api/jobs/models";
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

  const isFailed = job.status === "failed";
  const isDone = job.status === "completed";

  return (
    <li>
      <button
        type="button"
        aria-current={selected}
        onClick={handleClick}
        className={cn(
          "flex w-full flex-col gap-1 rounded-2xl border border-transparent p-3 text-left transition-colors duration-120 ease-calm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
          selected &&
            "border-edge bg-background/70 shadow-[var(--highlight)] hover:bg-background/70",
        )}
      >
        <span className="w-full truncate font-medium" title={job.fileName}>
          {job.fileName}
        </span>
        <span className="w-full truncate text-muted-foreground" title={text.detail}>
          {text.detail}
        </span>
        <span className="flex w-full items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex min-w-0 items-center gap-1.5",
              isDone && "text-success",
              isFailed && "text-destructive",
              !isDone && !isFailed && "text-muted-foreground",
            )}
          >
            {isFailed ? (
              <WarningCircleIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
            ) : (
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
            )}
            <span className="truncate">{text.status}</span>
          </span>
          <span className="shrink-0 text-muted-foreground">
            {formatDay(job.createdAt, t, language)}
          </span>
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
      className="glass-strong flex max-h-[28rem] shrink-0 flex-col gap-3 rounded-3xl p-4 text-xs lg:sticky lg:top-3 lg:max-h-[calc(var(--app-h)-7.5rem)] lg:w-72 lg:self-start"
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="text-title font-semibold">{t("jobs:history.title")}</h2>
        <Button variant="outline" size="sm" className="rounded-full px-3" onClick={onNew}>
          <PlusIcon aria-hidden />
          {t("jobs:history.new")}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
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
        <ul className="flex flex-col gap-2">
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
      </div>
    </aside>
  );
}
