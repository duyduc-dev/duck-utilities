package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ConversationEvent;
import com.duckutils.agent.dto.ConversationEventSink;
import com.duckutils.agent.services.ConversationEventService;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Service
public class ConversationEventServiceImpl implements ConversationEventService {

    static final int MAX_STREAMS_PER_USER = 10;
    /** A user stays online this long after a window closed, which covers a reload or a renewed token. */
    static final Duration OFFLINE_AFTER = Duration.ofSeconds(60);

    /** The windows of each user, oldest first. A list is only changed inside {@code compute}. */
    private final Map<UUID, List<Subscriber>> subscribers = new ConcurrentHashMap<>();

    /** When the last counting window of a user closed; kept for {@code OFFLINE_AFTER}. */
    private final Map<UUID, Instant> closedAt = new ConcurrentHashMap<>();

    /** Writes to the clients; a thread is busy only while something is being written. */
    private final Executor executor;

    private final Clock clock;

    @Autowired
    public ConversationEventServiceImpl() {
        this(
                Executors.newCachedThreadPool(Thread.ofPlatform().name("conversation-events-", 0).daemon().factory()),
                Clock.systemUTC());
    }

    ConversationEventServiceImpl(Executor executor, Clock clock) {
        this.executor = executor;
        this.clock = clock;
    }

    @Override
    public Runnable subscribe(UUID userId, ConversationEventSink sink, boolean countsAsOnline) {
        Subscriber subscriber = new Subscriber(userId, sink, countsAsOnline);
        List<Subscriber> evicted = new ArrayList<>();

        subscribers.compute(userId, (id, current) -> {
            List<Subscriber> windows = current == null ? new ArrayList<>() : new ArrayList<>(current);
            windows.add(subscriber);
            while (windows.size() > MAX_STREAMS_PER_USER) {
                Subscriber oldest = windows.removeFirst();
                rememberClosed(oldest);
                evicted.add(oldest);
            }
            return List.copyOf(windows);
        });
        evicted.forEach(Subscriber::close);

        // the first write sends the response headers, so the client knows that it is connected
        subscriber.add(Optional.empty());
        return () -> remove(subscriber);
    }

    @Override
    public boolean isOnline(UUID userId) {
        boolean isListening = subscribers.getOrDefault(userId, List.of()).stream()
                .anyMatch(window -> window.countsAsOnline);
        Instant closed = closedAt.get(userId);
        boolean hasJustClosed = closed != null && closed.isAfter(clock.instant().minus(OFFLINE_AFTER));
        return isListening || hasJustClosed;
    }

    @Override
    public void changed(UUID userId, UUID conversationId) {
        publish(userId, new ConversationEvent(ConversationEvent.CHANGED, conversationId));
    }

    @Override
    public void deleted(UUID userId, UUID conversationId) {
        publish(userId, new ConversationEvent(ConversationEvent.DELETED, conversationId));
    }

    @Override
    public void keepalive() {
        subscribers.values().forEach(windows -> windows.forEach(window -> window.add(Optional.empty())));

        // forget who has been gone for long enough to be offline
        Instant cutoff = clock.instant().minus(OFFLINE_AFTER);
        closedAt.values().removeIf(closed -> !closed.isAfter(cutoff));
    }

    @PreDestroy
    void shutDown() {
        if (executor instanceof ExecutorService service) {
            service.shutdownNow();
        }
    }

    private void publish(UUID userId, ConversationEvent event) {
        Runnable send = () -> subscribers.getOrDefault(userId, List.of())
                .forEach(window -> window.add(Optional.of(event)));

        // a client that hears of a change reads it at once, so the change has to be committed first
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            send.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                send.run();
            }
        });
    }

    private void remove(Subscriber subscriber) {
        subscribers.computeIfPresent(subscriber.userId, (id, current) -> {
            // a window can be removed twice; only the first time is when it closed
            if (current.contains(subscriber)) {
                rememberClosed(subscriber);
            }
            List<Subscriber> windows = current.stream().filter(window -> window != subscriber).toList();
            return windows.isEmpty() ? null : windows;
        });
    }

    private void rememberClosed(Subscriber subscriber) {
        if (subscriber.countsAsOnline) {
            closedAt.put(subscriber.userId, clock.instant());
        }
    }

    /** One window and what still has to be written to it, by one thread at a time. */
    private final class Subscriber {

        private final UUID userId;
        private final ConversationEventSink sink;
        private final boolean countsAsOnline;

        /** An empty entry is a keepalive. A set: a slow client gets an event that repeats only once. */
        private final Set<Optional<ConversationEvent>> pending = new LinkedHashSet<>();
        private boolean closed;
        private boolean writing;

        Subscriber(UUID userId, ConversationEventSink sink, boolean countsAsOnline) {
            this.userId = userId;
            this.sink = sink;
            this.countsAsOnline = countsAsOnline;
        }

        synchronized void add(Optional<ConversationEvent> event) {
            pending.add(event);
            startWriting();
        }

        synchronized void close() {
            closed = true;
            startWriting();
        }

        private synchronized void startWriting() {
            if (!writing) {
                writing = true;
                executor.execute(this::write);
            }
        }

        private void write() {
            while (true) {
                Optional<ConversationEvent> next = null; // stays null when the stream is to be closed
                synchronized (this) {
                    if (!closed) {
                        Iterator<Optional<ConversationEvent>> waiting = pending.iterator();
                        if (!waiting.hasNext()) {
                            writing = false;
                            return;
                        }
                        next = waiting.next();
                        waiting.remove();
                    }
                }

                // outside the lock: this waits for a slow client, and publishing must not
                try {
                    if (next == null) {
                        sink.complete();
                        return; // "writing" stays set: nothing is written after this
                    }
                    if (next.isPresent()) {
                        sink.send(next.get());
                    } else {
                        sink.keepalive();
                    }
                } catch (IOException | RuntimeException e) {
                    remove(this);
                    return; // the client is gone
                }
            }
        }
    }
}
