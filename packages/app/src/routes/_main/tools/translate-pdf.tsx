import { createFileRoute } from "@tanstack/react-router";
import { HistoryPanel } from "@/containers/HistoryPanel";
import { validateJobSearch } from "@/utilities/jobs";
import { ToolPage } from "@/containers/ToolPage";
import { translationApi } from "@/api/translatePdf";
import { describeInHistory } from "@/app/TranslatePdf/service";
import { TranslationView } from "@/app/TranslatePdf/TranslationView";
import { UploadForm } from "@/app/TranslatePdf/UploadForm";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_main/tools/translate-pdf")({
  validateSearch: validateJobSearch,
  component: TranslatePdfPage,
});

function TranslatePdfPage() {
  const { t } = useT();
  const { id } = Route.useSearch();
  const navigate = Route.useNavigate();
  const handleNew = () => void navigate({ search: {} });
  const handleOpen = (next: string) => void navigate({ search: { id: next } });

  return (
    <ToolPage
      title={t("jobs:translation.title")}
      description={t("jobs:translation.subtitle")}
      history={
        <HistoryPanel
          api={translationApi}
          label={t("jobs:translation.history")}
          emptyText={t("jobs:translation.historyEmpty")}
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
  );
}
