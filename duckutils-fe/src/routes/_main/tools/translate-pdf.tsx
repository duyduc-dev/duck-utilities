import { createFileRoute } from '@tanstack/react-router'
import { HistoryPanel } from '@/features/translations/history-panel'
import { TranslationView } from '@/features/translations/translation-view'
import { UploadForm } from '@/features/translations/upload-form'

export const Route = createFileRoute('/_main/tools/translate-pdf')({
  // The router reads a numeric id from the URL as a number.
  validateSearch: ({ id }: Record<string, unknown>): { id?: string } =>
    typeof id === 'string' || typeof id === 'number' ? { id: String(id) } : {},
  component: TranslatePdfPage,
})

function TranslatePdfPage() {
  const { id } = Route.useSearch()
  const navigate = Route.useNavigate()
  const handleNew = () => void navigate({ search: {} })
  const handleOpen = (next: string) => void navigate({ search: { id: next } })

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <HistoryPanel selectedId={id} onNew={handleNew} onOpen={handleOpen} />
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 lg:p-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Translate PDF</h1>
          <p className="text-muted-foreground">Keeps the layout, figures, tables and references</p>
        </div>
        {id ? (
          <TranslationView key={id} id={id} onNew={handleNew} onOpen={handleOpen} />
        ) : (
          <UploadForm onCreated={handleOpen} />
        )}
      </div>
    </div>
  )
}
