package com.duckutils.agent.entities;

import java.util.List;

/** One step of a translation; status is waiting, running, completed or failed. */
public record PdfTranslationStep(String id, String label, String status) {

    public static final String WAITING = "waiting";
    public static final String RUNNING = "running";
    public static final String COMPLETED = "completed";
    public static final String FAILED = "failed";

    /** Shown until the agent reports its steps; same ids and labels as it uses. */
    public static List<PdfTranslationStep> initial() {
        return List.of(
                new PdfTranslationStep("pdf_translation.download_pdf", "Download PDF", WAITING),
                new PdfTranslationStep("pdf_translation.extract_pdf_content", "Extract Content", WAITING),
                new PdfTranslationStep("pdf_translation.translate_content", "Translate Content", WAITING),
                new PdfTranslationStep("pdf_translation.rebuild_pdf", "Rebuild PDF", WAITING),
                new PdfTranslationStep("pdf_translation.upload_pdf", "Upload PDF", WAITING));
    }

    public PdfTranslationStep withStatus(String newStatus) {
        return new PdfTranslationStep(id, label, newStatus);
    }
}
