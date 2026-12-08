package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.AgentRunClient;
import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.agent.entities.AgentTask;
import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.repositories.PdfTranslationRepository;
import com.duckutils.agent.services.PdfTranslationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class PdfTranslationServiceImpl
        extends AbstractAgentTaskService<PdfTranslation, PdfTranslationResponse>
        implements PdfTranslationService {

    public PdfTranslationServiceImpl(
            PdfTranslationRepository repository,
            AgentRunClient agent,
            TransactionTemplate transaction
    ) {
        super(
                new Kind(
                        "pdf_translation",
                        "translation",
                        "translated",
                        SOURCE_BUCKET,
                        RESULT_BUCKET,
                        ".pdf"),
                repository,
                agent,
                transaction
        );
    }

    @Override
    public PdfTranslationResponse createTranslation(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage,
            String targetLanguage
    ) {
        PdfTranslation translation = new PdfTranslation();
        translation.setId(id);
        translation.setUserId(userId);
        translation.setFileName(fileName);
        translation.setSourcePath(sourcePath);
        translation.setSourceLanguage(sourceLanguage);
        translation.setTargetLanguage(targetLanguage);
        return saveAndStartRun(translation);
    }

    @Override
    protected PdfTranslationResponse toResponse(PdfTranslation translation) {
        return PdfTranslationResponse.from(translation);
    }

    @Override
    protected List<AgentTask.Step> initialSteps() {
        return List.of(
                new AgentTask.Step("pdf_translation.download_pdf", "Download PDF", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_translation.extract_pdf_content", "Extract Content", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_translation.translate_content", "Translate Content", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_translation.rebuild_pdf", "Rebuild PDF", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_translation.upload_pdf", "Upload PDF", AgentTask.Step.Status.WAITING));
    }

    @Override
    protected PdfTranslation copyOptions(PdfTranslation previous) {
        PdfTranslation next = new PdfTranslation();
        next.setTargetLanguage(previous.getTargetLanguage());
        return next;
    }

    @Override
    protected String downloadName(PdfTranslation translation) {
        // "report.pdf" in Vietnamese is downloaded as "report.vi.pdf"
        String name = translation.getFileName().replaceFirst("(?i)\\.pdf$", "");
        return name + "." + translation.getTargetLanguage() + ".pdf";
    }

    @Override
    protected void addToPayload(PdfTranslation translation, Map<String, Object> payload) {
        payload.put("target_language", translation.getTargetLanguage());

        // the agent reuses the pages the earlier run translated
        if (translation.getRetryOf() != null) {
            payload.put("retry_of", translation.getRetryOf().toString());
        }
    }

    @Override
    protected void copyDetails(PdfTranslation translation, AgentRunSnapshot run) {
        // page counts of the translate step
        AgentRunSnapshot.Progress progress = run.progress();
        if (progress != null && progress.total() != null) {
            translation.setProgressTotal(progress.total());
            translation.setProgressCompleted(progress.completed() == null ? 0 : progress.completed());
            translation.setProgressFailed(progress.failed() == null ? 0 : progress.failed());
        }
    }
}
