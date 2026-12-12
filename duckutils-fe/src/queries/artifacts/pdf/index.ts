import { useMutation } from "@tanstack/react-query";
import { printArtifactPdf } from "@/api/artifacts";
import { buildPdfHtml } from "@/containers/ArtifactView/pdfDocument";

export function useArtifactPdf() {
  return useMutation({
    mutationFn: async ({ title, markdown }: { title: string; markdown: string }) =>
      printArtifactPdf(await buildPdfHtml(title, markdown)),
  });
}
