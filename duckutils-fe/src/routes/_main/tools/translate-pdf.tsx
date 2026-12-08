import { createFileRoute } from '@tanstack/react-router'
import { HistoryPanel } from '@/features/jobs/history-panel'
import { validateJobSearch } from '@/features/jobs/service'
import { ToolPage } from '@/features/jobs/tool-page'
import { translationApi } from '@/features/translations/api'
import { describeInHistory } from '@/features/translations/service'
import { TranslationView } from '@/features/translations/translation-view'
import { UploadForm } from '@/features/translations/upload-form'

export const Route = createFileRoute('/_main/tools/translate-pdf')({
  validateSearch: validateJobSearch,
  component: TranslatePdfPage,
})

function TranslatePdfPage() {
  const { id } = Route.useSearch()
  const navigate = Route.useNavigate()
  const handleNew = () => void navigate({ search: {} })
  const handleOpen = (next: string) => void navigate({ search: { id: next } })

  return (
    <ToolPage
      title="Translate PDF"
      description="Keeps the layout, figures, tables and references"
      history={
        <HistoryPanel
          api={translationApi}
          label="Translation history"
          emptyText="Your translations will appear here."
          describe={describeInHistory}
          selectedId={id}
          onNew={handleNew}
          onOpen={handleOpen}
        />
      }
    >
      {id ? (
        <TranslationView key={id} id={id} onNew={handleNew} onOpen={handleOpen} />
      ) : (
        <UploadForm onCreated={handleOpen} />
      )}
    </ToolPage>
  )
}
