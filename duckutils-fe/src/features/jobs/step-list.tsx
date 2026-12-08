import { cn } from '@/lib/utils'
import type { Job, JobStep } from './models'
import { isActive } from './service'

/** Page progress of one step, for the tools that report it. */
export interface StepPages {
  stepIndex: number
  completed: number
  total: number
}

interface StepRowProps {
  step: JobStep
  number: number
  job: Job
  pages: StepPages | undefined
}

function StepRow({ step, number, job, pages }: StepRowProps) {
  // A step left "running" on a finished job was interrupted, not still working.
  const interrupted = step.status === 'running' && !isActive(job)
  const failed = step.status === 'failed' || (interrupted && job.status === 'failed')
  const running = step.status === 'running' && !interrupted
  const done = step.status === 'completed'

  let note = 'Waiting'
  if (done) note = 'Done'
  else if (failed) note = 'Failed'
  else if (interrupted) note = 'Stopped'
  else if (running) note = 'In progress'
  if (running && pages) note = `${pages.completed} of ${pages.total} pages`

  return (
    <li className="flex flex-col gap-2 border-b py-3">
      <div
        className={cn(
          'flex items-center gap-2.5',
          failed ? 'text-destructive' : !done && !running && 'text-muted-foreground',
        )}
      >
        <span aria-hidden className="flex size-5 items-center justify-center border border-current text-[11px]">
          {done ? '✓' : failed ? '!' : number}
        </span>
        <span className={cn('flex-1', (running || failed) && 'font-semibold')}>{step.label}</span>
        <span>{note}</span>
      </div>
      {running && pages && pages.total > 0 ? (
        <div
          role="progressbar"
          aria-label="Pages translated"
          aria-valuemin={0}
          aria-valuemax={pages.total}
          aria-valuenow={pages.completed}
          className="ml-7.5 h-1.5 bg-muted"
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${Math.min(100, (pages.completed / pages.total) * 100)}%` }}
          />
        </div>
      ) : null}
    </li>
  )
}

interface StepListProps {
  job: Job
  steps: JobStep[]
  pages?: StepPages
}

export function StepList({ job, steps, pages }: StepListProps) {
  return (
    <ol className="flex flex-col border-t">
      {steps.map((step, index) => (
        <StepRow
          key={step.id}
          step={step}
          number={index + 1}
          job={job}
          pages={pages?.stepIndex === index ? pages : undefined}
        />
      ))}
    </ol>
  )
}
