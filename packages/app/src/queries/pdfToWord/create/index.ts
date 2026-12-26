import { conversionApi } from "@/api/pdfToWord";
import { useCreateJob } from "@/queries/jobs/create";

// List, get, cancel, retry and download are shared by all file tools: see queries/jobs.
export const useCreateConversion = () => useCreateJob(conversionApi);
