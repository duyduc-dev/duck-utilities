import { JobView, type JobDescription } from '@/features/jobs/job-view'
import { StepList } from '@/features/jobs/step-list'
import { translationApi } from './api'
import type { Translation } from './models'
import { completedSummary, formatRoute, STATUS_BADGE, stepPagesOf, stepsOf } from './service'

function describe(translation: Translation): JobDescription {
  const keptPages = (translation.progress?.completed ?? 0) > 0

  return {
    subtitle: formatRoute(translation),
    badge: STATUS_BADGE[translation.status],
    steps: (
      <StepList job={translation} steps={stepsOf(translation)} pages={stepPagesOf(translation)} />
    ),
    actions: {
      runningNote: 'You can leave this page; the translation keeps going.',
      completedSummary: completedSummary(translation),
      anotherLabel: 'Translate another',
      downloadLabel: 'Download PDF',
      failedTitle: 'Translation failed',
      cancelledTitle: 'Translation cancelled',
      keptNote: keptPages ? 'Pages already translated are kept.' : '',
      retryLabel: keptPages ? 'Retry remaining pages' : 'Retry',
    },
  }
}

interface TranslationViewProps {
  id: string
  onNew: () => void
  onOpen: (id: string) => void
}

export function TranslationView(props: TranslationViewProps) {
  return <JobView api={translationApi} noun="translation" describe={describe} {...props} />
}
