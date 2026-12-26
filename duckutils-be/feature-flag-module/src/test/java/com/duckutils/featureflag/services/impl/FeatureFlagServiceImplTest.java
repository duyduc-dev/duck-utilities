package com.duckutils.featureflag.services.impl;

import com.duckutils.common.exceptions.ApiException;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.repositories.FeatureFlagRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class FeatureFlagServiceImplTest {

    FeatureFlagRepository repository;
    MutableClock clock;
    FeatureFlagServiceImpl service;
    FeatureFlag herdr;
    FeatureFlag unknownRow;
    ListAppender<ILoggingEvent> logs;
    final UUID listedUser = UUID.randomUUID();
    final UUID otherUser = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        repository = mock(FeatureFlagRepository.class);
        clock = new MutableClock();
        service = new FeatureFlagServiceImpl(repository, clock);
        herdr = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("claude_agent")
                .enabled(false)
                .description("Herdr route")
                .build();
        unknownRow = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("old_flag")
                .enabled(true)
                .description("not in the enum")
                .build();
        logs = new ListAppender<>();
        logs.start();
        ((Logger) LoggerFactory.getLogger(FeatureFlagServiceImpl.class)).addAppender(logs);
        when(repository.findAll()).thenReturn(List.of(herdr));
        when(repository.findByKey("claude_agent")).thenReturn(Optional.of(herdr));
        when(repository.saveAndFlush(any(FeatureFlag.class))).thenAnswer(call -> call.getArgument(0));
    }

    @AfterEach
    void tearDown() {
        ((Logger) LoggerFactory.getLogger(FeatureFlagServiceImpl.class)).detachAppender(logs);
    }

    @Test
    void returnsEveryFlagWithItsValue() {
        assertThat(service.enabledFlags(null)).isEqualTo(Map.of(FeatureFlagKey.CLAUDE_AGENT, false));
    }

    @Test
    void returnsBothFlagsWithTheirOwnValues() {
        FeatureFlag browserTools = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("browser_tools")
                .enabled(true)
                .description("Browser tools")
                .build();
        when(repository.findAll()).thenReturn(List.of(herdr, browserTools));

        assertThat(service.enabledFlags(null)).isEqualTo(Map.of(
                FeatureFlagKey.CLAUDE_AGENT, false,
                FeatureFlagKey.BROWSER_TOOLS, true));
    }

    @Test
    void setsOneFlagWithoutTouchingTheOther() {
        FeatureFlag browserTools = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("browser_tools")
                .enabled(false)
                .description("Browser tools")
                .build();
        when(repository.findByKey("browser_tools")).thenReturn(Optional.of(browserTools));

        service.update(FeatureFlagKey.BROWSER_TOOLS, true, FeatureFlagAudience.ALL, Set.of(), UUID.randomUUID());

        assertThat(browserTools.isEnabled()).isTrue();
        assertThat(herdr.isEnabled()).isFalse();
    }

    private void flagWith(boolean enabled, FeatureFlagAudience audience) {
        herdr.setEnabled(enabled);
        herdr.setAudience(audience);
        herdr.setUserIds(new java.util.HashSet<>(Set.of(listedUser)));
    }

    @Test
    void aDisabledFlagIsOffForEveryoneWhateverTheAudience() {
        for (FeatureFlagAudience audience : FeatureFlagAudience.values()) {
            flagWith(false, audience);
            clock.advance(Duration.ofSeconds(10));

            assertThat(service.enabledFlags(listedUser)).as("%s listed", audience).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
            assertThat(service.enabledFlags(otherUser)).as("%s other", audience).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
        }
    }

    @Test
    void anEnabledFlagForAllIsOnForEveryone() {
        flagWith(true, FeatureFlagAudience.ALL);

        assertThat(service.enabledFlags(listedUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
        assertThat(service.enabledFlags(otherUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
        assertThat(service.enabledFlags(null)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
    }

    @Test
    void anEnabledFlagOnlyForListedUsersIsOnOnlyForThem() {
        flagWith(true, FeatureFlagAudience.ONLY_LISTED);

        assertThat(service.enabledFlags(listedUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
        assertThat(service.enabledFlags(otherUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
        assertThat(service.enabledFlags(null)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
    }

    @Test
    void anEnabledFlagForAllExceptListedUsersIsOffOnlyForThem() {
        flagWith(true, FeatureFlagAudience.ALL_EXCEPT_LISTED);

        assertThat(service.enabledFlags(listedUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
        assertThat(service.enabledFlags(otherUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
        assertThat(service.enabledFlags(null)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
    }

    @Test
    void oneCachedReadServesEveryUser() {
        flagWith(true, FeatureFlagAudience.ONLY_LISTED);

        service.enabledFlags(listedUser);
        service.enabledFlags(otherUser);
        service.enabledFlags(null);

        verify(repository, times(1)).findAll();
    }

    @Test
    void anUpdateStoresTheAudienceAndTheUsers() {
        UUID adminId = UUID.randomUUID();

        FeatureFlag updated = service.update(
                FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, Set.of(listedUser), adminId);

        assertThat(updated.getAudience()).isEqualTo(FeatureFlagAudience.ONLY_LISTED);
        assertThat(updated.getUserIds()).containsExactly(listedUser);
    }

    @Test
    void anUpdateForAllStoresAnEmptyList() {
        flagWith(true, FeatureFlagAudience.ONLY_LISTED);

        FeatureFlag updated = service.update(
                FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(listedUser), UUID.randomUUID());

        assertThat(updated.getUserIds()).isEmpty();
    }

    @Test
    void anUpdateClearsTheCacheForTheAudienceToo() {
        flagWith(true, FeatureFlagAudience.ALL);
        assertThat(service.enabledFlags(otherUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);

        service.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, Set.of(listedUser), UUID.randomUUID());

        assertThat(service.enabledFlags(otherUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);
        assertThat(service.enabledFlags(listedUser)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
    }

    @Test
    void aRowNotInTheEnumIsLeftOutOfTheFlagsAndTheList() {
        when(repository.findAll()).thenReturn(List.of(herdr, unknownRow));
        when(repository.findAll(any(org.springframework.data.domain.Sort.class))).thenReturn(List.of(herdr, unknownRow));

        assertThat(service.enabledFlags(null)).containsOnlyKeys(FeatureFlagKey.CLAUDE_AGENT);
        assertThat(service.list()).containsExactly(herdr);
    }

    @Test
    void aRowNotInTheEnumIsLoggedOnce() {
        when(repository.findAll()).thenReturn(List.of(herdr, unknownRow));
        when(repository.findAll(any(org.springframework.data.domain.Sort.class))).thenReturn(List.of(herdr, unknownRow));

        service.enabledFlags(null);
        clock.advance(Duration.ofSeconds(10));
        service.enabledFlags(null);
        service.list();

        assertThat(logs.list).hasSize(1);
        assertThat(logs.list.get(0).getLevel()).isEqualTo(Level.WARN);
        assertThat(logs.list.get(0).getFormattedMessage()).contains("old_flag");
    }

    @Test
    void readsTheDatabaseOnceWithinFiveSeconds() {
        service.enabledFlags(null);
        clock.advance(Duration.ofSeconds(4));
        service.enabledFlags(null);

        verify(repository, times(1)).findAll();
    }

    @Test
    void readsTheDatabaseAgainAfterFiveSeconds() {
        service.enabledFlags(null);
        clock.advance(Duration.ofSeconds(5));
        service.enabledFlags(null);

        verify(repository, times(2)).findAll();
    }

    @Test
    void anUpdateClearsTheCache() {
        assertThat(service.enabledFlags(null)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, false);

        UUID adminId = UUID.randomUUID();
        service.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(), adminId);

        // the repository now holds the new value; the cached false must not be served
        assertThat(service.enabledFlags(null)).containsEntry(FeatureFlagKey.CLAUDE_AGENT, true);
        verify(repository, times(2)).findAll();
    }

    @Test
    void anUpdateStoresTheValueAndTheAdmin() {
        UUID adminId = UUID.randomUUID();

        FeatureFlag updated = service.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(), adminId);

        assertThat(updated.isEnabled()).isTrue();
        assertThat(updated.getUpdatedBy()).isEqualTo(adminId);
    }

    @Test
    void aKeyWithoutARowIsNotFound() {
        when(repository.findByKey("claude_agent")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(), UUID.randomUUID()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("claude_agent");
        assertThatThrownBy(() -> service.get(FeatureFlagKey.CLAUDE_AGENT)).isInstanceOf(ApiException.class);
    }

    /** A clock the test moves forward by hand. */
    static class MutableClock extends Clock {

        private Instant now = Instant.parse("2026-12-16T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
