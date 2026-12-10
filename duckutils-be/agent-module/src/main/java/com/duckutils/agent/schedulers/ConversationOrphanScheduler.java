package com.duckutils.agent.schedulers;

import com.duckutils.agent.services.ConversationReplyService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Fails replies left "running" by a stopped backend, so the conversation can take new messages. */
@Component
@RequiredArgsConstructor
@Slf4j
public class ConversationOrphanScheduler {

    private final ConversationReplyService replies;

    @Scheduled(fixedDelayString = "${app.conversation.orphan-check-interval-ms:15000}")
    public void failOrphans() {
        int failed = replies.failOrphans();
        if (failed > 0) {
            log.warn("Marked {} orphaned conversation replies as failed", failed);
        }
    }
}
