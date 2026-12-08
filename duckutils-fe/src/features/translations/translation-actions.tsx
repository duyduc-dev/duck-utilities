import { DownloadSimpleIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import type { Translation } from './models'
import { useCancelTranslation, useDownloadTranslation, useRetryTranslation } from './queries'
import { formatPages, pageCountOf } from './service'

interface ActionsProps {
  translation: Translation
  onNew: () => void
  onOpen: (id: string) => void
}

function ActionError({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <div role="alert" className="text-destructive">
      {error.message}
    </div>
  )
}

function RunningActions({ translation }: { translation: Translation }) {
  const cancel = useCancelTranslation()

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-muted-foreground">
          You can leave this page; the translation keeps going.
        </span>
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate(translation.id)}
        >
          Cancel
        </Button>
      </div>
      <ActionError error={cancel.error} />
    </>
  )
}

function CompletedActions({ translation, onNew }: Omit<ActionsProps, 'onOpen'>) {
  const download = useDownloadTranslation()
  const pages = pageCountOf(translation)
  const failedPages = translation.progress?.failed ?? 0

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          {pages === null ? 'Translation finished.' : `${formatPages(pages - failedPages)} translated.`}{' '}
          {failedPages ? `${formatPages(failedPages)} could not be translated. ` : ''}
          Check names, numbers and terms before you share it.
        </span>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="px-4" onClick={onNew}>
            Translate another
          </Button>
          <Button
            size="lg"
            className="px-4"
            disabled={download.isPending}
            onClick={() => download.mutate(translation)}
          >
            <DownloadSimpleIcon aria-hidden />
            Download PDF
          </Button>
        </div>
      </div>
      <ActionError error={download.error} />
    </>
  )
}

/** For failed and cancelled translations, the two that can be retried. */
function StoppedActions({ translation, onNew, onOpen }: ActionsProps) {
  const retry = useRetryTranslation()
  const failed = translation.status === 'failed'
  const keptPages = (translation.progress?.completed ?? 0) > 0

  const handleRetry = () =>
    retry.mutate(translation.id, { onSuccess: (next) => onOpen(String(next.id)) })

  return (
    <>
      <div
        role={failed ? 'alert' : undefined}
        className={`flex flex-wrap items-center justify-between gap-3 border p-3 ${failed ? 'border-destructive' : ''}`}
      >
        <div className="min-w-0">
          <div className="font-semibold">
            {failed ? 'Translation failed' : 'Translation cancelled'}
          </div>
          <div className="break-words text-muted-foreground">
            {failed ? `${translation.error ?? 'Something went wrong.'} ` : ''}
            {keptPages ? 'Pages already translated are kept.' : ''}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="px-4" onClick={onNew}>
            Start over
          </Button>
          <Button size="lg" className="px-4" disabled={retry.isPending} onClick={handleRetry}>
            {keptPages ? 'Retry remaining pages' : 'Retry'}
          </Button>
        </div>
      </div>
      <ActionError error={retry.error} />
    </>
  )
}

export function TranslationActions(props: ActionsProps) {
  const { status } = props.translation
  if (status === 'queued' || status === 'running') return <RunningActions {...props} />
  if (status === 'completed') return <CompletedActions {...props} />
  return <StoppedActions {...props} />
}
