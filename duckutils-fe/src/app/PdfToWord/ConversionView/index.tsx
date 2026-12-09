import { JobView, type JobDescription } from "@/containers/JobView";
import { stepsOf } from "@/utilities/jobs";
import { StepList } from "@/containers/StepList";
import { conversionApi } from "@/api/pdfToWord";
import { PENDING_STEPS } from "@/app/PdfToWord/constants";
import type { Conversion } from "@/api/pdfToWord/models";
import { completedSummary, formatSummary, STATUS_BADGE } from "@/app/PdfToWord/service";

function describe(conversion: Conversion): JobDescription {
  return {
    subtitle: formatSummary(conversion),
    badge: STATUS_BADGE[conversion.status],
    steps: <StepList job={conversion} steps={stepsOf(conversion, PENDING_STEPS)} />,
    actions: {
      runningNote:
        "This can take several minutes. You can leave this page; the conversion keeps going.",
      completedSummary: completedSummary(conversion),
      anotherLabel: "Convert another",
      downloadLabel: "Download Word file",
      failedTitle: "Conversion failed",
      cancelledTitle: "Conversion cancelled",
      keptNote: "",
      retryLabel: "Retry",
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
