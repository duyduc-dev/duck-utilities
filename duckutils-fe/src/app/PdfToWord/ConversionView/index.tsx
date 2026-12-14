import { JobView, type JobDescription } from "@/containers/JobView";
import { stepsOf } from "@/utilities/jobs";
import { StepList } from "@/containers/StepList";
import { conversionApi } from "@/api/pdfToWord";
import { PENDING_STEPS } from "@/app/PdfToWord/constants";
import type { Conversion } from "@/api/pdfToWord/models";
import { completedSummary, formatSummary, statusBadge } from "@/app/PdfToWord/service";
import type { Translate } from "@/i18n/models";

function describe(conversion: Conversion, t: Translate): JobDescription {
  return {
    subtitle: formatSummary(conversion, t),
    badge: statusBadge(conversion, t),
    steps: <StepList job={conversion} steps={stepsOf(conversion, PENDING_STEPS)} />,
    actions: {
      runningNote: t("jobs:conversion.runningNote"),
      completedSummary: completedSummary(conversion, t),
      anotherLabel: t("jobs:conversion.another"),
      downloadLabel: t("jobs:conversion.download"),
      failedTitle: t("jobs:conversion.failedTitle"),
      cancelledTitle: t("jobs:conversion.cancelledTitle"),
      keptNote: "",
      retryLabel: t("common:actions.retry"),
    },
  };
}

interface ConversionViewProps {
  id: string;
  onNew: () => void;
  onOpen: (id: string) => void;
}

export function ConversionView(props: ConversionViewProps) {
  return <JobView api={conversionApi} noun="conversion" describe={describe} {...props} />;
}
