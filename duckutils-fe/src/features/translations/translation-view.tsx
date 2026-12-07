import { FileTextIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api/api-error'
import { useTranslation } from './queries'
import { formatRoute, STATUS_BADGE } from './service'
import { StepList } from './step-list'
import { TranslationActions } from './translation-actions'

interface TranslationViewProps {
  id: string
  onNew: () => void
  onOpen: (id: string) => void
}

export function TranslationView({ id, onNew, onOpen }: TranslationViewProps) {
  const { data: translation, error, refetch } = useTranslation(id)

  if (!translation) {
    if (!error) return <Skeleton className="h-64 w-full" aria-label="Loading translation" />
    const missing = error instanceof ApiError && error.httpStatus === 404
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span role="alert">{missing ? 'This translation was not found.' : error.message}</span>
          <div className="flex gap-2">
            {missing ? null : (
              <Button variant="outline" onClick={() => void refetch()}>
                Try again
              </Button>
            )}
            <Button onClick={onNew}>New translation</Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
            <FileTextIcon className="size-5" aria-hidden />
          </div>
          <div className="min-w-50 flex-1">
            <div className="text-sm font-medium break-all">{translation.fileName}</div>
            <div className="text-muted-foreground">{formatRoute(translation)}</div>
          </div>
          <span role="status" className="border px-2 py-0.5 font-medium">
            {STATUS_BADGE[translation.status]}
          </span>
        </div>
        <StepList translation={translation} />
        {error ? (
          <div role="alert" className="text-destructive">
            Could not update the status. {error.message}
          </div>
        ) : null}
        <TranslationActions translation={translation} onNew={onNew} onOpen={onOpen} />
      </CardContent>
    </Card>
  )
}
