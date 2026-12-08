package com.duckutils.core.service.pdftranslation;

import com.duckutils.agentgateway.client.AgentRunClient;
import com.duckutils.agentgateway.exception.AgentCallException;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.entity.PdfTranslation;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Starts and cancels runs on the agent service. */
@Component
@RequiredArgsConstructor
@Slf4j
public class PdfTranslationRunner {

    private static final String WORKFLOW = "pdf_translation";
    private static final String REJECTED = "The translation service rejected the request.";

    private final AgentRunClient agent;
    private final PdfTranslationSynchronizer synchronizer;

    /**
     * Starts the run of a saved translation. If the agent cannot take it, the translation stays in
     * the history as failed and the caller gets a 502.
     */
    public void start(PdfTranslation translation) {
        UUID id = translation.getId();
        try {
            agent.startRun(id.toString(), translation.getUserId().toString(), WORKFLOW, payload(translation));
        } catch (AgentCallException e) {
            String message = e.isRejected() ? REJECTED : PdfTranslationSynchronizer.UNAVAILABLE;
            synchronizer.fail(id, message);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, message);
        }
        synchronizer.markRunning(id);
    }

    public void cancel(PdfTranslation translation) {
        UUID id = translation.getId();
        try {
            agent.cancelRun(id.toString(), translation.getUserId().toString());
            synchronizer.sync(id); // takes over how far the run got
        } catch (AgentCallException e) {
            log.warn("Cancelling translation {} without the agent: {}", id, e.getMessage());
        }
        synchronizer.cancelled(id); // no effect if the sync already finished it
    }

    private Map<String, Object> payload(PdfTranslation translation) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("source_bucket", PdfTranslationFiles.SOURCE_BUCKET);
        payload.put("source_path", translation.getSourcePath());
        payload.put("source_language", translation.getSourceLanguage());
        payload.put("target_language", translation.getTargetLanguage());
        payload.put("target_bucket", PdfTranslationFiles.RESULT_BUCKET);
        payload.put("target_path", translation.getId() + ".pdf");
        if (translation.getRetryOf() != null) {
            payload.put("retry_of", translation.getRetryOf().toString());
        }
        return payload;
    }
}
