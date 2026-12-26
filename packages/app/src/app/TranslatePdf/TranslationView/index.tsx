import { JobView, type JobDescription } from "@/containers/JobView";
import { stepsOf } from "@/utilities/jobs";
import { StepList } from "@/containers/StepList";
import { translationApi } from "@/api/translatePdf";
import { PENDING_STEPS } from "@/app/TranslatePdf/constants";
import type { Translation } from "@/api/translatePdf/models";
import {
  completedSummary,
  formatRoute,
  statusBadge,
  stepPagesOf,
} from "@/app/TranslatePdf/service";
import type { Translate } from "@/i18n/models";

function describe(translation: Translation, t: Translate): JobDescription {
  const keptPages = (translation.progress?.completed ?? 0) > 0;

  return {
    subtitle: formatRoute(translation, t),
    badge: statusBadge(translation, t),
    steps: (
      <StepList
        job={translation}
        steps={stepsOf(translation, PENDING_STEPS)}
        pages={stepPagesOf(translation)}
      />
    ),
    actions: {
      runningNote: t("jobs:translation.runningNote"),
      completedSummary: completedSummary(translation, t),
      anotherLabel: t("jobs:translation.another"),
      downloadLabel: t("jobs:translation.download"),
      failedTitle: t("jobs:translation.failedTitle"),
      cancelledTitle: t("jobs:translation.cancelledTitle"),
      keptNote: keptPages ? t("jobs:translation.keptNote") : "",
      retryLabel: keptPages ? t("jobs:translation.retryRemaining") : t("common:actions.retry"),
    },
  };
}

interface TranslationViewProps {
  id: string;
  onNew: () => void;
  onOpen: (id: string) => void;
}

export function TranslationView(props: TranslationViewProps) {
  return <JobView api={translationApi} noun="translation" describe={describe} {...props} />;
}
