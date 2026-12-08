import { createFileRoute } from '@tanstack/react-router'
import { HistoryPanel } from '@/features/jobs/history-panel'
import { validateJobSearch } from '@/features/jobs/service'
import { ToolPage } from '@/features/jobs/tool-page'
import { conversionApi } from '@/features/pdf-to-word/api'
import { ConversionView } from '@/features/pdf-to-word/conversion-view'
import { describeInHistory } from '@/features/pdf-to-word/service'
import { UploadForm } from '@/features/pdf-to-word/upload-form'

export const Route = createFileRoute('/_main/tools/pdf-to-word')({
  validateSearch: validateJobSearch,
  component: PdfToWordPage,
})

function PdfToWordPage() {
  const { id } = Route.useSearch()
  const navigate = Route.useNavigate()
  const handleNew = () => void navigate({ search: {} })
  const handleOpen = (next: string) => void navigate({ search: { id: next } })

  return (
    <ToolPage
      title="PDF to Word"
      description="Turns a PDF into an editable .docx file"
      history={
        <HistoryPanel
          api={conversionApi}
          label="Conversion history"
          emptyText="Your conversions will appear here."
          describe={describeInHistory}
          selectedId={id}
          onNew={handleNew}
          onOpen={handleOpen}
        />
      }
    >
      {id ? (
        <ConversionView key={id} id={id} onNew={handleNew} onOpen={handleOpen} />
      ) : (
        <UploadForm onCreated={handleOpen} />
      )}
    </ToolPage>
  )
}
