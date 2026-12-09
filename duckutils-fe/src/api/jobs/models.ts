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
