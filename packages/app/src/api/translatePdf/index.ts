import { createJobApi } from "@/api/jobs";
import type { Translation } from "@/api/translatePdf/models";

const translatedFileName = ({ fileName, targetLanguage }: Translation) =>
  `${fileName.replace(/\.pdf$/i, "")}.${targetLanguage}.pdf`;

export const translationApi = createJobApi<Translation>({
  key: "translations",
  root: "/v1/translate-pdf",
  fallbackName: translatedFileName,
});
