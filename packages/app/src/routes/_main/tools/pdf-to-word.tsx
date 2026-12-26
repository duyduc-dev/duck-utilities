import { createFileRoute } from "@tanstack/react-router";
import { HistoryPanel } from "@/containers/HistoryPanel";
import { validateJobSearch } from "@/utilities/jobs";
import { ToolPage } from "@/containers/ToolPage";
import { conversionApi } from "@/api/pdfToWord";
import { ConversionView } from "@/app/PdfToWord/ConversionView";
import { describeInHistory } from "@/app/PdfToWord/service";
import { UploadForm } from "@/app/PdfToWord/UploadForm";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_main/tools/pdf-to-word")({
  validateSearch: validateJobSearch,
  component: PdfToWordPage,
});

function PdfToWordPage() {
  const { t } = useT();
  const { id } = Route.useSearch();
  const navigate = Route.useNavigate();
  const handleNew = () => void navigate({ search: {} });
  const handleOpen = (next: string) => void navigate({ search: { id: next } });

  return (
    <ToolPage
      title={t("jobs:conversion.title")}
      description={t("jobs:conversion.subtitle")}
      history={
        <HistoryPanel
          api={conversionApi}
          label={t("jobs:conversion.history")}
          emptyText={t("jobs:conversion.historyEmpty")}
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
  );
}
