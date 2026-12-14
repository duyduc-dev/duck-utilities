package com.duckutils.agent.services.impl;

import com.duckutils.agent.entities.UsageSettings;
import com.duckutils.agent.entities.UsageUserLimit;
import com.duckutils.agent.entities.UsageWindow;
import com.duckutils.agent.entities.UsageWindowId;
import com.duckutils.agent.enums.UsageScope;
import com.duckutils.agent.repositories.UsageResetRepository;
import com.duckutils.agent.repositories.UsageSettingsRepository;
import com.duckutils.agent.repositories.UsageUserLimitRepository;
import com.duckutils.agent.repositories.UsageWindowRepository;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.common.exceptions.UsageLimitReachedException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class UsageLimitServiceImplTest {

    private final UsageSettingsRepository settings = mock(UsageSettingsRepository.class);
    private final UsageUserLimitRepository overrides = mock(UsageUserLimitRepository.class);
    private final UsageWindowRepository windows = mock(UsageWindowRepository.class);
    private final UsageResetRepository resets = mock(UsageResetRepository.class);
    private final UsageLimitServiceImpl service = new UsageLimitServiceImpl(settings, overrides, windows, resets);
    private final UUID userId = UUID.randomUUID();
    private final UsageSettings defaults = new UsageSettings();
    private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    @BeforeEach
    void setUp() {
        when(settings.findById(UsageSettings.ID)).thenReturn(Optional.of(defaults));
    }

    private UsageWindow window(UsageScope scope, Instant startedAt, long used) {
        UsageWindow window = new UsageWindow();
        window.setId(new UsageWindowId(userId, scope));
        window.setStartedAt(startedAt);
        window.setUsed(used);
        return window;
    }

    @Test
    void aWindowThatIsOverCountsAsNothing() {
        defaults.setSessionTokenLimit(10L);
        when(windows.findByIdUserIdIn(any())).thenReturn(List.of(
                window(UsageScope.SESSION, now.minus(Duration.ofHours(6)), 100),
                window(UsageScope.WEEK, now.minus(Duration.ofHours(6)), 100)));

        var limits = service.limits(userId);

        assertThat(limits.session().used()).isZero();
        assertThat(limits.session().startedAt()).isNull();
        assertThat(limits.session().resetsAt()).isNull();
        assertThat(limits.session().windowSeconds()).isEqualTo(18_000);
        assertThat(limits.week().used()).isEqualTo(100);
        assertThat(limits.week().limit()).isNull();
        assertThat(limits.week().resetsAt()).isEqualTo(now.plus(Duration.ofDays(7)).minus(Duration.ofHours(6)));
        service.requireAllowed(userId);
    }

    @Test
    void refusesOnceAWindowIsUsedUpAndNamesTheOneThatEndsLater() {
        when(windows.findByIdUserIdIn(any())).thenReturn(List.of(
                window(UsageScope.SESSION, now, 10),
                window(UsageScope.WEEK, now, 10)));

        defaults.setSessionTokenLimit(10L);
        assertThatThrownBy(() -> service.requireAllowed(userId))
                .isInstanceOfSatisfying(UsageLimitReachedException.class, e -> {
                    assertThat(e.getDetails().scope()).isEqualTo("session");
                    assertThat(e.getDetails().resetsAt()).isEqualTo(now.plus(Duration.ofHours(5)));
                });

        defaults.setWeeklyTokenLimit(10L);
        assertThatThrownBy(() -> service.requireAllowed(userId))
                .isInstanceOfSatisfying(UsageLimitReachedException.class,
                        e -> assertThat(e.getDetails().scope()).isEqualTo("week"));
    }

    @Test
    void theOverrideOfAUserReplacesBothDefaults() {
        defaults.setSessionTokenLimit(1L);
        defaults.setWeeklyTokenLimit(1L);
        UsageUserLimit own = new UsageUserLimit();
        own.setUserId(userId);
        own.setWeeklyTokenLimit(5L);
        when(overrides.findAllById(any())).thenReturn(List.of(own));

        var limits = service.limits(userId);

        assertThat(limits.session().limit()).isNull();
        assertThat(limits.week().limit()).isEqualTo(5);
    }

    @Test
    void countsNothingForNoTokens() {
        service.record(userId, 0);

        verify(windows, never()).add(any(), anyString(), anyLong(), any(), any());
    }

    @Test
    void aResetThatCannotBeUsedClearsNothing() {
        assertThatThrownBy(() -> service.useReset(userId, UUID.randomUUID()))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(windows, never()).deleteById(any());
    }
}
