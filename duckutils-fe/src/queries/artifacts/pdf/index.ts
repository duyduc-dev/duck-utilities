import { useMutation } from "@tanstack/react-query";
import { printArtifactPdf } from "@/api/artifacts";
import type { PageSettings } from "@/api/artifacts/models";
import { buildPdfHtml } from "@/containers/ArtifactView/pdfDocumentService";

export function useArtifactPdf() {
  return useMutation({
    mutationFn: async (document: { title: string; markdown: string; settings: PageSettings }) =>
      printArtifactPdf(await buildPdfHtml(document.title, document.markdown, document.settings)),
  });
}
