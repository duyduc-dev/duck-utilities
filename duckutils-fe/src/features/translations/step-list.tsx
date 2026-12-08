import { cn } from '@/lib/utils'
import type { Translation, TranslationStep } from './models'
import { isActive, isTranslateStep, stepsOf } from './service'

interface StepRowProps {
  step: TranslationStep
  number: number
  translation: Translation
  showsPages: boolean
}

function StepRow({ step, number, translation, showsPages }: StepRowProps) {
  const { progress } = translation
  // A step left "running" on a finished translation was interrupted, not still working.
  const interrupted = step.status === 'running' && !isActive(translation)
  const failed = step.status === 'failed' || (interrupted && translation.status === 'failed')
  const running = step.status === 'running' && !interrupted
  const done = step.status === 'completed'

  let note = 'Waiting'
  if (done) note = 'Done'
  else if (failed) note = 'Failed'
  else if (interrupted) note = 'Stopped'
  else if (running) note = 'In progress'
  if (running && showsPages && progress) note = `${progress.completed} of ${progress.total} pages`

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
      {running && showsPages && progress && progress.total > 0 ? (
        <div
          role="progressbar"
          aria-label="Pages translated"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.completed}
          className="ml-7.5 h-1.5 bg-muted"
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${Math.min(100, (progress.completed / progress.total) * 100)}%` }}
          />
        </div>
      ) : null}
    </li>
  )
}

export function StepList({ translation }: { translation: Translation }) {
  const steps = stepsOf(translation)

  return (
    <ol className="flex flex-col border-t">
      {steps.map((step, index) => (
        <StepRow
          key={step.id}
          step={step}
          number={index + 1}
          translation={translation}
          showsPages={isTranslateStep(steps, index)}
        />
      ))}
    </ol>
  )
}
