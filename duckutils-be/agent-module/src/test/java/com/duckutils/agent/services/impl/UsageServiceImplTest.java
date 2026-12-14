package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.UsageResponse;
import com.duckutils.agent.repositories.UsageRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class UsageServiceImplTest {

    private final UsageRepository usage = mock(UsageRepository.class);
    private final UsageServiceImpl service = new UsageServiceImpl(
            usage, Clock.fixed(Instant.parse("2026-12-14T20:00:00Z"), ZoneOffset.UTC));
    private final UUID userId = UUID.randomUUID();

    private static UsageRepository.Counts counts(long today, long week, long month) {
        UsageRepository.Counts counts = mock(UsageRepository.Counts.class);
        when(counts.getToday()).thenReturn(today);
        when(counts.getWeek()).thenReturn(week);
        when(counts.getMonth()).thenReturn(month);
        return counts;
    }

    @BeforeEach
    void setUp() {
        UsageRepository.Counts chats = counts(1, 2, 3);
        UsageRepository.Counts messages = counts(4, 5, 6);
        UsageRepository.Counts documents = counts(7, 8, 9);
        when(usage.chats(any(), any(), any(), any())).thenReturn(chats);
        when(usage.messages(any(), any(), any(), any())).thenReturn(messages);
        when(usage.documents(any(), any(), any(), any())).thenReturn(documents);
        when(usage.storageBytes(
                any(),
                anyString(),
                anyString(),
                anyString(),
                anyString(),
                anyString(),
                anyString())).thenReturn(10L);
    }

    @Test
    void putsTheCountsTogether() {
        assertThat(service.of(userId, null)).isEqualTo(new UsageResponse(
                new UsageResponse.Period(1, 4, 7),
                new UsageResponse.Period(2, 5, 8),
                new UsageResponse.Period(3, 6, 9),
                10));
    }

    @Test
    void startsTheDaysAtMidnightOfTheTimeZone() {
        // 20:00 UTC is already the next day in Vietnam
        service.of(userId, "Asia/Ho_Chi_Minh");

        verify(usage).chats(
                userId,
                Instant.parse("2026-12-14T17:00:00Z"),
                Instant.parse("2026-12-08T17:00:00Z"),
                Instant.parse("2026-11-15T17:00:00Z"));
    }

    @Test
    void takesUtcWhenTheTimeZoneIsMissingOrUnknown() {
        service.of(userId, "Mars/Olympus");
        service.of(userId, " ");

        verify(usage, org.mockito.Mockito.times(2)).chats(
                userId,
                Instant.parse("2026-12-14T00:00:00Z"),
                Instant.parse("2026-12-08T00:00:00Z"),
                Instant.parse("2026-11-15T00:00:00Z"));
    }
}
