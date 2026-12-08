import { useCreateJob } from '@/features/jobs/queries'
import { conversionApi } from './api'

// List, get, cancel, retry and download are shared by all file tools: see features/jobs/queries.
export const useCreateConversion = () => useCreateJob(conversionApi)
