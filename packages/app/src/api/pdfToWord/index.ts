import { createJobApi } from "@/api/jobs";
import type { Conversion } from "@/api/pdfToWord/models";

const wordFileName = ({ fileName }: Conversion) => `${fileName.replace(/\.pdf$/i, "")}.docx`;

export const conversionApi = createJobApi<Conversion>({
  key: "pdf-to-word",
  root: "/v1/pdf-to-word",
  fallbackName: wordFileName,
});
