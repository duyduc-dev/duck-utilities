package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.UsageResponse;
import com.duckutils.agent.repositories.UsageRepository;
import com.duckutils.agent.services.PdfToWordService;
import com.duckutils.agent.services.PdfTranslationService;
import com.duckutils.agent.services.UsageService;
import com.duckutils.common.Avatars;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

@Service
public class UsageServiceImpl implements UsageService {

    private final UsageRepository usage;
    private final Clock clock;

    @Autowired
    public UsageServiceImpl(UsageRepository usage) {
        this(usage, Clock.systemUTC());
    }

    UsageServiceImpl(UsageRepository usage, Clock clock) {
        this.usage = usage;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public UsageResponse of(UUID userId, String timeZone) {
        // UTC when the name is missing or unknown
        ZoneId zone = ZoneOffset.UTC;
        if (timeZone != null && !timeZone.isBlank()) {
            try {
                zone = ZoneId.of(timeZone);
            } catch (DateTimeException e) {
                // stays UTC
            }
        }

        // each period starts at a midnight of the zone, and includes today
        LocalDate day = LocalDate.ofInstant(clock.instant(), zone);
        Instant today = day.atStartOfDay(zone).toInstant();
        Instant week = day.minusDays(6).atStartOfDay(zone).toInstant();
        Instant month = day.minusDays(29).atStartOfDay(zone).toInstant();

        UsageRepository.Counts chats = usage.chats(userId, today, week, month);
        UsageRepository.Counts messages = usage.messages(userId, today, week, month);
        UsageRepository.Counts documents = usage.documents(userId, today, week, month);
        return new UsageResponse(
                new UsageResponse.Period(chats.getToday(), messages.getToday(), documents.getToday()),
                new UsageResponse.Period(chats.getWeek(), messages.getWeek(), documents.getWeek()),
                new UsageResponse.Period(chats.getMonth(), messages.getMonth(), documents.getMonth()),
                usage.storageBytes(
                        userId,
                        PdfTranslationService.SOURCE_BUCKET,
                        PdfTranslationService.RESULT_BUCKET,
                        PdfToWordService.SOURCE_BUCKET,
                        PdfToWordService.RESULT_BUCKET,
                        Avatars.BUCKET,
                        Avatars.URL_PREFIX));
    }
}
