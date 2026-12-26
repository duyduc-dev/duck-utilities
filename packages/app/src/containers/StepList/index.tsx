import { DuckWalker } from "@duckutils/ui-kit/components/DuckWalker";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { Job, JobStep, StepPages } from "@/api/jobs/models";
import { describeStep } from "@/utilities/jobs";
import { useT } from "@/i18n";
import { stepName, waitedStep } from "./service";

interface StepRowProps {
  step: JobStep;
  number: number;
  job: Job;
  pages: StepPages | undefined;
  walking: boolean;
}

function StepRow({ step, number, job, pages, walking }: StepRowProps) {
  const { t } = useT();
  const { done, running, failed, note } = describeStep(step, job, pages, t);

  return (
    <li className="flex flex-col gap-2 border-b py-3">
      <div
        className={cn(
          "flex items-center gap-2.5",
          failed ? "text-destructive" : !done && !running && "text-muted-foreground",
        )}
      >
        {walking ? (
          // the size of the number box it stands in for
          <DuckWalker walking className="my-0" />
        ) : (
          <span
            aria-hidden
            className="flex size-5 items-center justify-center rounded-lg border border-current text-[11px]"
          >
            {done ? "✓" : failed ? "!" : number}
          </span>
        )}
        <span className={cn("flex-1", (running || failed) && "font-semibold")}>
          {stepName(step, t)}
        </span>
        <span>{note}</span>
      </div>
      {running && pages && pages.total > 0 ? (
        <div
          role="progressbar"
          aria-label={t("jobs:pagesTranslated")}
          aria-valuemin={0}
          aria-valuemax={pages.total}
          aria-valuenow={pages.completed}
          className="ml-7.5 h-1.5 rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${Math.min(100, (pages.completed / pages.total) * 100)}%` }}
          />
        </div>
      ) : null}
    </li>
  );
}

interface StepListProps {
  job: Job;
  steps: JobStep[];
  pages?: StepPages;
  /** False where the duck is already shown elsewhere. */
  walks?: boolean;
}

export function StepList({ job, steps, pages, walks = true }: StepListProps) {
  const waited = walks ? waitedStep(job, steps) : -1;

  return (
    <ol className="flex flex-col border-t">
      {steps.map((step, index) => (
        <StepRow
          key={step.id}
          step={step}
          number={index + 1}
          job={job}
          pages={pages?.stepIndex === index ? pages : undefined}
          walking={index === waited}
        />
      ))}
    </ol>
  );
}
