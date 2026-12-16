package com.duckutils.featureflag.services.impl;

import com.duckutils.common.exceptions.ApiException;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.duckutils.featureflag.entities.FeatureFlag;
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

    @BeforeEach
    void setUp() {
        repository = mock(FeatureFlagRepository.class);
        clock = new MutableClock();
        service = new FeatureFlagServiceImpl(repository, clock);
        herdr = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("herdr_chat")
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
        when(repository.findByKey("herdr_chat")).thenReturn(Optional.of(herdr));
        when(repository.saveAndFlush(any(FeatureFlag.class))).thenAnswer(call -> call.getArgument(0));
    }

    @AfterEach
    void tearDown() {
        ((Logger) LoggerFactory.getLogger(FeatureFlagServiceImpl.class)).detachAppender(logs);
    }

    @Test
    void returnsEveryFlagWithItsValue() {
        assertThat(service.enabledFlags()).isEqualTo(Map.of(FeatureFlagKey.HERDR_CHAT, false));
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

        assertThat(service.enabledFlags()).isEqualTo(Map.of(
                FeatureFlagKey.HERDR_CHAT, false,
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

        service.setEnabled(FeatureFlagKey.BROWSER_TOOLS, true, UUID.randomUUID());

        assertThat(browserTools.isEnabled()).isTrue();
        assertThat(herdr.isEnabled()).isFalse();
    }

    @Test
    void aRowNotInTheEnumIsLeftOutOfTheFlagsAndTheList() {
        when(repository.findAll()).thenReturn(List.of(herdr, unknownRow));
        when(repository.findAll(any(org.springframework.data.domain.Sort.class))).thenReturn(List.of(herdr, unknownRow));

        assertThat(service.enabledFlags()).containsOnlyKeys(FeatureFlagKey.HERDR_CHAT);
        assertThat(service.list()).containsExactly(herdr);
    }

    @Test
    void aRowNotInTheEnumIsLoggedOnce() {
        when(repository.findAll()).thenReturn(List.of(herdr, unknownRow));
        when(repository.findAll(any(org.springframework.data.domain.Sort.class))).thenReturn(List.of(herdr, unknownRow));

        service.enabledFlags();
        clock.advance(Duration.ofSeconds(10));
        service.enabledFlags();
        service.list();

        assertThat(logs.list).hasSize(1);
        assertThat(logs.list.get(0).getLevel()).isEqualTo(Level.WARN);
        assertThat(logs.list.get(0).getFormattedMessage()).contains("old_flag");
    }

    @Test
    void readsTheDatabaseOnceWithinFiveSeconds() {
        service.enabledFlags();
        clock.advance(Duration.ofSeconds(4));
        service.enabledFlags();

        verify(repository, times(1)).findAll();
    }

    @Test
    void readsTheDatabaseAgainAfterFiveSeconds() {
        service.enabledFlags();
        clock.advance(Duration.ofSeconds(5));
        service.enabledFlags();

        verify(repository, times(2)).findAll();
    }

    @Test
    void anUpdateClearsTheCache() {
        assertThat(service.enabledFlags()).containsEntry(FeatureFlagKey.HERDR_CHAT, false);

        UUID adminId = UUID.randomUUID();
        service.setEnabled(FeatureFlagKey.HERDR_CHAT, true, adminId);

        // the repository now holds the new value; the cached false must not be served
        assertThat(service.enabledFlags()).containsEntry(FeatureFlagKey.HERDR_CHAT, true);
        verify(repository, times(2)).findAll();
    }

    @Test
    void anUpdateStoresTheValueAndTheAdmin() {
        UUID adminId = UUID.randomUUID();

        FeatureFlag updated = service.setEnabled(FeatureFlagKey.HERDR_CHAT, true, adminId);

        assertThat(updated.isEnabled()).isTrue();
        assertThat(updated.getUpdatedBy()).isEqualTo(adminId);
    }

    @Test
    void aKeyWithoutARowIsNotFound() {
        when(repository.findByKey("herdr_chat")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.setEnabled(FeatureFlagKey.HERDR_CHAT, true, UUID.randomUUID()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("herdr_chat");
        assertThatThrownBy(() -> service.get(FeatureFlagKey.HERDR_CHAT)).isInstanceOf(ApiException.class);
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
