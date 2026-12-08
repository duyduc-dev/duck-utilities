import { JobView, type JobDescription } from '@/features/jobs/job-view'
import { StepList } from '@/features/jobs/step-list'
import { conversionApi } from './api'
import type { Conversion } from './models'
import { completedSummary, formatSummary, STATUS_BADGE, stepsOf } from './service'

function describe(conversion: Conversion): JobDescription {
  return {
    subtitle: formatSummary(conversion),
    badge: STATUS_BADGE[conversion.status],
    steps: <StepList job={conversion} steps={stepsOf(conversion)} />,
    actions: {
      runningNote:
        'This can take several minutes. You can leave this page; the conversion keeps going.',
      completedSummary: completedSummary(conversion),
      anotherLabel: 'Convert another',
      downloadLabel: 'Download Word file',
      failedTitle: 'Conversion failed',
      cancelledTitle: 'Conversion cancelled',
      keptNote: '',
      retryLabel: 'Retry',
    },
  }
}

interface ConversionViewProps {
  id: string
  onNew: () => void
  onOpen: (id: string) => void
}

export function ConversionView(props: ConversionViewProps) {
  return <JobView api={conversionApi} noun="conversion" describe={describe} {...props} />
}
