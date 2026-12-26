import { translationApi } from "@/api/translatePdf";
import { useCreateJob } from "@/queries/jobs/create";

// List, get, cancel, retry and download are shared by all file tools: see queries/jobs.
export const useCreateTranslation = () => useCreateJob(translationApi);
