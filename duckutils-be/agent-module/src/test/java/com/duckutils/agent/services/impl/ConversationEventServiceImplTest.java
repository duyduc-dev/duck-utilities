package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ConversationEvent;
import com.duckutils.agent.dto.ConversationEventSink;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class ConversationEventServiceImplTest {

    private Instant now = Instant.parse("2026-01-01T00:00:00Z");

    private final Clock clock = new Clock() {
        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    };

    /** Writes on the calling thread, so a test sees the result at once. */
    private final ConversationEventServiceImpl service = new ConversationEventServiceImpl(Runnable::run, clock);

    private final UUID userA = UUID.randomUUID();
    private final UUID userB = UUID.randomUUID();
    private final UUID chat = UUID.randomUUID();

    static class Window implements ConversationEventSink {
        final List<ConversationEvent> events = new CopyOnWriteArrayList<>();
        int keepalives;
        boolean completed;
        boolean broken;

        @Override
        public void send(ConversationEvent event) throws IOException {
            if (broken) {
                throw new IOException("client gone");
            }
            events.add(event);
        }

        @Override
        public void keepalive() throws IOException {
            if (broken) {
                throw new IOException("client gone");
            }
            keepalives++;
        }

        @Override
        public void complete() {
            completed = true;
        }
    }

    @AfterEach
    void endTransaction() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void aUserHearsOnlyOfTheirOwnChats() {
        Window a = new Window();
        Window secondA = new Window();
        Window b = new Window();
        service.subscribe(userA, a, true);
        service.subscribe(userA, secondA, true);
        service.subscribe(userB, b, true);

        service.changed(userA, chat);
        service.deleted(userA, chat);
        service.changed(userA, null);

        assertThat(a.events).containsExactly(
                new ConversationEvent("changed", chat),
                new ConversationEvent("deleted", chat),
                new ConversationEvent("changed", null));
        assertThat(secondA.events).isEqualTo(a.events);
        assertThat(b.events).isEmpty();
    }

    @Test
    void theEleventhWindowClosesTheOldest() {
        List<Window> windows = new ArrayList<>();
        Window other = new Window();
        service.subscribe(userB, other, true);
        for (int i = 0; i < 11; i++) {
            windows.add(new Window());
            service.subscribe(userA, windows.get(i), true);
        }

        service.changed(userA, chat);

        assertThat(windows.getFirst().completed).isTrue();
        assertThat(windows.getFirst().events).isEmpty();
        assertThat(windows.subList(1, 11)).allSatisfy(window -> {
            assertThat(window.completed).isFalse();
            assertThat(window.events).hasSize(1);
        });
        assertThat(other.completed).isFalse();
    }

    @Test
    void aWindowThatDisconnectedOrIsGoneGetsNothingMore() {
        Window closed = new Window();
        Window broken = new Window();
        Runnable disconnect = service.subscribe(userA, closed, true);
        service.subscribe(userA, broken, true);

        disconnect.run();
        broken.broken = true;
        service.keepalive(); // finds the broken one
        broken.broken = false;
        service.changed(userA, chat);
        service.keepalive();

        assertThat(closed.events).isEmpty();
        assertThat(broken.events).isEmpty();
        assertThat(closed.keepalives).isEqualTo(1); // the one of connecting
        assertThat(broken.keepalives).isEqualTo(1);
    }

    @Test
    void aUserIsOnlineWhileAWindowIsOpenAndSixtySecondsAfterTheLastOne() {
        assertThat(service.isOnline(userA)).isFalse();
        Runnable first = service.subscribe(userA, new Window(), true);
        Runnable second = service.subscribe(userA, new Window(), true);
        assertThat(service.isOnline(userA)).isTrue();
        assertThat(service.isOnline(userB)).isFalse();

        first.run();
        now = now.plusSeconds(600);
        assertThat(service.isOnline(userA)).isTrue(); // the second is still open

        second.run();
        now = now.plusSeconds(59);
        service.keepalive();
        second.run(); // removing again does not start the minute over
        assertThat(service.isOnline(userA)).isTrue();

        now = now.plusSeconds(1);
        assertThat(service.isOnline(userA)).isFalse();
    }

    @Test
    void aWindowOfAnAdminSignedInAsTheUserDoesNotMakeThemOnline() {
        Window admin = new Window();
        Runnable disconnect = service.subscribe(userA, admin, false);
        service.changed(userA, chat);

        assertThat(admin.events).hasSize(1);
        assertThat(service.isOnline(userA)).isFalse();

        disconnect.run();
        assertThat(service.isOnline(userA)).isFalse();
    }

    @Test
    void insideATransactionAnEventWaitsForTheCommit() {
        Window a = new Window();
        service.subscribe(userA, a, true);
        TransactionSynchronizationManager.initSynchronization();

        service.changed(userA, chat);

        assertThat(a.events).isEmpty();
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        assertThat(a.events).hasSize(1);
    }

    @Test
    void aSlowWindowDoesNotHoldUpThePublisherOrTheOtherWindows() throws Exception {
        ConversationEventServiceImpl threaded = new ConversationEventServiceImpl();
        CountDownLatch blocked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch received = new CountDownLatch(3);
        Window slow = new Window() {
            @Override
            public void send(ConversationEvent event) throws IOException {
                blocked.countDown();
                try {
                    release.await();
                } catch (InterruptedException e) {
                    throw new IllegalStateException(e);
                }
                super.send(event);
                received.countDown();
            }
        };
        Window fast = new Window() {
            @Override
            public void send(ConversationEvent event) throws IOException {
                super.send(event);
                received.countDown();
            }
        };
        threaded.subscribe(userA, slow, true);
        threaded.changed(userA, chat);
        assertThat(blocked.await(5, TimeUnit.SECONDS)).isTrue();
        threaded.subscribe(userA, fast, true);

        // the slow window is still writing: these two wait for it, as one because they are the same
        threaded.deleted(userA, chat);
        threaded.deleted(userA, chat);

        assertThat(slow.events).isEmpty();
        release.countDown();
        assertThat(received.await(5, TimeUnit.SECONDS)).isTrue();
        assertThat(slow.events).containsExactly(
                new ConversationEvent("changed", chat),
                new ConversationEvent("deleted", chat));
        threaded.shutDown();
    }
}
