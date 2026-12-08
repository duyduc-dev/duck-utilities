package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.AgentRunClient;
import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfToWordResponse;
import com.duckutils.agent.entities.AgentTask;
import com.duckutils.agent.entities.PdfToWord;
import com.duckutils.agent.repositories.PdfToWordRepository;
import com.duckutils.agent.services.PdfToWordService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;

@Service
public class PdfToWordServiceImpl
        extends AbstractAgentTaskService<PdfToWord, PdfToWordResponse>
        implements PdfToWordService {

    public PdfToWordServiceImpl(
            PdfToWordRepository repository,
            AgentRunClient agent,
            TransactionTemplate transaction
    ) {
        super(
                new Kind(
                        "pdf_to_word",
                        "conversion",
                        "converted",
                        SOURCE_BUCKET,
                        RESULT_BUCKET,
                        ".docx"),
                repository,
                agent,
                transaction
        );
    }

    @Override
    public PdfToWordResponse createConversion(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage
    ) {
        PdfToWord conversion = new PdfToWord();
        conversion.setId(id);
        conversion.setUserId(userId);
        conversion.setFileName(fileName);
        conversion.setSourcePath(sourcePath);
        conversion.setSourceLanguage(sourceLanguage);
        return saveAndStartRun(conversion);
    }

    @Override
    protected PdfToWordResponse toResponse(PdfToWord conversion) {
        return PdfToWordResponse.from(conversion);
    }

    @Override
    protected List<AgentTask.Step> initialSteps() {
        return List.of(
                new AgentTask.Step("pdf_to_word.download_pdf", "Download PDF", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_to_word.convert_to_word", "Convert to Word", AgentTask.Step.Status.WAITING),
                new AgentTask.Step("pdf_to_word.upload_word", "Upload Word file", AgentTask.Step.Status.WAITING));
    }

    @Override
    protected PdfToWord copyOptions(PdfToWord previous) {
        return new PdfToWord(); // a conversion has no options of its own
    }

    @Override
    protected String downloadName(PdfToWord conversion) {
        return conversion.getFileName().replaceFirst("(?i)\\.pdf$", "") + ".docx";
    }

    @Override
    protected void copyDetails(PdfToWord conversion, AgentRunSnapshot run) {
        // only the result of a finished run says how many pages were scanned
        if (run.result() != null && run.result().get("scanned_pages") instanceof Number scannedPages) {
            conversion.setScannedPages(scannedPages.intValue());
        }
    }
}
