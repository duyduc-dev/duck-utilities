package com.duckutils.agent.schedulers;

import com.duckutils.agent.services.ConversationAttachmentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Removes chat attachments nobody will use: uploads that were never sent and files of deleted messages. */
@Component
@RequiredArgsConstructor
@Slf4j
public class ConversationAttachmentScheduler {

    private final ConversationAttachmentService attachments;

    @Scheduled(
            initialDelayString = "${app.conversation.attachment-cleanup-interval-ms:3600000}",
            fixedDelayString = "${app.conversation.attachment-cleanup-interval-ms:3600000}")
    public void cleanUp() {
        try {
            int removed = attachments.cleanUp();
            if (removed > 0) {
                log.info("Removed {} unused chat attachment files", removed);
            }
        } catch (RuntimeException e) {
            log.warn("The chat attachment cleanup failed: {}", e.getMessage());
        }
    }
}
