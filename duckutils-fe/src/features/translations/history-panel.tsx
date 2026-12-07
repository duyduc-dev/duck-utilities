import { PlusIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { Translation } from './models'
import { useTranslations } from './queries'
import { formatDay, formatPages, formatRoute, historyStatus, pageCountOf } from './service'

interface HistoryItemProps {
  translation: Translation
  selected: boolean
  onOpen: (id: string) => void
}

function HistoryItem({ translation, selected, onOpen }: HistoryItemProps) {
  const pages = pageCountOf(translation)

  return (
    <li>
      <button
        type="button"
        aria-current={selected}
        onClick={() => onOpen(String(translation.id))}
        className={cn(
          'flex w-full flex-col gap-0.5 border border-transparent px-2.5 py-2 text-left hover:bg-muted',
          selected && 'border-border bg-muted',
        )}
      >
        <span className="w-full truncate font-medium">{translation.fileName}</span>
        <span className="text-muted-foreground">
          {formatRoute(translation)}
          {pages === null ? '' : ` · ${formatPages(pages)}`}
        </span>
        <span className="flex w-full flex-wrap justify-between gap-1">
          <span className={cn(translation.status === 'failed' && 'text-destructive')}>
            {historyStatus(translation)}
          </span>
          <span className="text-muted-foreground">{formatDay(translation.createdAt)}</span>
        </span>
      </button>
    </li>
  )
}

interface HistoryPanelProps {
  selectedId: string | undefined
  onNew: () => void
  onOpen: (id: string) => void
}

export function HistoryPanel({ selectedId, onNew, onOpen }: HistoryPanelProps) {
  const { data: translations, error, refetch } = useTranslations()

  return (
    <aside
      aria-label="Translation history"
      className="flex max-h-72 shrink-0 flex-col gap-3 overflow-auto border-b bg-sidebar p-3 text-xs lg:max-h-none lg:w-72 lg:border-r lg:border-b-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">History</h2>
        <Button variant="outline" size="sm" onClick={onNew}>
          <PlusIcon aria-hidden />
          New
        </Button>
      </div>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-destructive">
          {error.message}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : null}
      {!translations && !error ? <Skeleton className="h-16 w-full" aria-label="Loading history" /> : null}
      {translations?.length === 0 ? (
        <p className="border border-dashed px-3 py-6 text-center text-muted-foreground">
          Your translations will appear here.
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {translations?.map((translation) => (
          <HistoryItem
            key={translation.id}
            translation={translation}
            selected={String(translation.id) === selectedId}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </aside>
  )
}
