/** What the file tools (Translate PDF, PDF to Word) have in common. */
type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

type StepStatus = "waiting" | "running" | "completed" | "failed";

export interface JobStep {
  id: string;
  label: string;
  status: StepStatus;
}

/** Page progress of one step, for the tools that report it. */
export interface StepPages {
  stepIndex: number;
  completed: number;
  total: number;
}

/** How one step is shown. */
export interface StepState {
  done: boolean;
  running: boolean;
  failed: boolean;
  note: string;
}

export interface Job {
  id: string;
  fileName: string;
  sourceLanguage: string;
  status: JobStatus;
  steps: JobStep[];
  pageCount: number | null;
  error: string | null;
  retryOf: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The endpoints every file tool has: list, get, create, cancel, retry, download. */
export interface JobApi<T extends Job> {
  /** First part of the query keys. */
  key: string;
  list: () => Promise<T[]>;
  get: (id: string) => Promise<T>;
  create: (fields: Record<string, string | Blob>) => Promise<T>;
  cancel: (id: string) => Promise<T>;
  retry: (id: string) => Promise<T>;
  download: (job: T) => Promise<void>;
}
