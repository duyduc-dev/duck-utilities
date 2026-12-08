package com.duckutils.core.webhook;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.WebhookEvent;
import com.duckutils.core.facade.PdfToWordFacade;
import com.duckutils.core.facade.PdfTranslationFacade;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/internal/webhooks")
@RequiredArgsConstructor
@Tag(name = "Agent webhook", description = "Called by the agent service with the internal API key")
public class AgentWebhookController {

    private final PdfTranslationFacade translationFacade;
    private final PdfToWordFacade conversionFacade;
    private final ObjectMapper objectMapper;

    @PostMapping
    public ResponseDto<Void> receive(@RequestBody WebhookEvent event) {
        if (event.type() == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "type: is required");
        }

        // every type so far carries a run record
        AgentRunSnapshot run;
        try {
            run = objectMapper.treeToValue(event.payload(), AgentRunSnapshot.class);
        } catch (JsonProcessingException e) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "payload: is not a run record");
        }
        if (run == null || run.threadId() == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "payload.thread_id: is required");
        }

        // one case for each type of event
        switch (event.type()) {
            case TRANSLATION_PDF_CHANGE_STATUS -> translationFacade.updateTranslationStatus(run.threadId(), run);
            case PDF_TO_WORD_CHANGE_STATUS -> conversionFacade.updateConversionStatus(run.threadId(), run);
        }

        return ResponseDto.success(null);
    }
}
