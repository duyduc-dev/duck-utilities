package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.UserActivityResponse;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.repositories.PdfToWordRepository;
import com.duckutils.agent.repositories.PdfTranslationRepository;
import com.duckutils.agent.services.UserActivityService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserActivityServiceImpl implements UserActivityService {

    private final AgentConversationRepository conversations;
    private final PdfTranslationRepository translations;
    private final PdfToWordRepository wordJobs;

    @Override
    @Transactional(readOnly = true)
    public UserActivityResponse of(UUID userId) {
        return new UserActivityResponse(
                conversations.countByUserId(userId),
                translations.countByUserId(userId),
                wordJobs.countByUserId(userId));
    }
}
