package com.duckutils.core.config;

import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.impl.ConversationServiceImpl;
import com.duckutils.common.exceptions.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The pages of the chat list against a real Postgres with the migrations; skipped without Docker. */
@DataJpaTest(properties = {"spring.config.name=conversation-paging-test", "spring.jpa.hibernate.ddl-auto=none"})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers(disabledWithoutDocker = true)
class ConversationPagingTest {

    @SpringBootConfiguration(proxyBeanMethods = false)
    @EntityScan("com.duckutils.agent")
    @EnableJpaRepositories("com.duckutils.agent.repositories")
    static class App {
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(
            DockerImageName.parse("pgvector/pgvector:pg18").asCompatibleSubstituteFor("postgres"))
            // where this image keeps its data
            .withTmpFs(java.util.Map.of("/var/lib/postgresql", "rw"));

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired
    AgentConversationRepository conversations;
    @Autowired
    JdbcTemplate jdbc;

    ConversationServiceImpl service;
    UUID userId;
    UUID otherId;

    @BeforeEach
    void setUp() {
        service = new ConversationServiceImpl(conversations, null, null, null, null, null);
        userId = user();
        otherId = user();
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into users (id, email, password_hash) values (?, ?, ?)", id, id + "@example.invalid", "unused");
        return id;
    }

    private UUID chat(UUID owner, String title, String updatedAt) {
        UUID id = UUID.randomUUID();
        Timestamp at = Timestamp.from(Instant.parse(updatedAt));
        jdbc.update("insert into agent_conversations (id, user_id, title, created_at, updated_at) values (?, ?, ?, ?, ?)",
                id, owner, title, at, at);
        return id;
    }

    /** Every page from the first to the last. */
    private List<UUID> readAll(String query, int limit) {
        List<UUID> ids = new ArrayList<>();
        String cursor = null;
        do {
            ConversationPageResponse page = service.page(userId, query, cursor, limit);
            assertThat(page.items()).hasSizeLessThanOrEqualTo(limit);
            page.items().stream().map(ConversationSummaryResponse::id).forEach(ids::add);
            cursor = page.nextCursor();
        } while (cursor != null);
        return ids;
    }

    @Test
    void pagesHaveEveryChatOnceNewestFirstAlsoAmongEqualDates() {
        List<UUID> expected = new ArrayList<>();
        expected.add(chat(userId, "newest", "2026-03-01T10:00:00.000002Z"));
        expected.add(chat(userId, "a microsecond older", "2026-03-01T10:00:00.000001Z"));
        List<UUID> same = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            same.add(chat(userId, "same " + i, "2026-02-01T10:00:00Z"));
        }
        // Postgres orders ids by their bytes, which is the order of their text
        same.sort((a, b) -> b.toString().compareTo(a.toString()));
        expected.addAll(same);
        expected.add(chat(userId, "oldest", "2026-01-01T10:00:00Z"));
        chat(otherId, "not mine", "2026-02-01T10:00:00Z");

        for (int limit : new int[] {1, 2, 3, 10, 100}) {
            assertThat(readAll(null, limit)).as("limit %d", limit).containsExactlyElementsOf(expected);
        }
        assertThat(service.page(userId, null, null, 10).nextCursor()).isNull();
    }

    @Test
    void thirtyByDefaultAndSearchFiltersEveryPageByTitleTakenLiterally() {
        for (int i = 0; i < 31; i++) {
            chat(userId, "Nginx " + i, "2026-02-01T10:00:00Z");
        }
        UUID percent = chat(userId, "100% sure", "2026-02-02T10:00:00Z");
        chat(userId, "1000 sure", "2026-02-02T10:00:00Z");
        chat(otherId, "nginx of another user", "2026-02-02T10:00:00Z");

        assertThat(service.page(userId, null, null, null).items()).hasSize(30);
        assertThat(readAll(" NGINX ", 4)).hasSize(31).doesNotHaveDuplicates();
        assertThat(readAll("0%", 1)).containsExactly(percent);
    }

    @Test
    void aCursorOfAnotherUserShowsOnlyOnesOwnChats() {
        chat(otherId, "theirs 1", "2026-02-02T10:00:00Z");
        chat(otherId, "theirs 2", "2026-02-01T10:00:00Z");
        UUID own = chat(userId, "mine", "2026-01-01T10:00:00Z");

        String theirCursor = service.page(otherId, null, null, 1).nextCursor();

        assertThat(service.page(userId, null, theirCursor, 10).items())
                .extracting(ConversationSummaryResponse::id)
                .containsExactly(own);
    }

    @Test
    void aBadCursorOrLimitIsABadRequest() {
        for (String cursor : List.of(
                "%%%",
                encode("no separator"),
                encode("yesterday|" + UUID.randomUUID()),
                encode("2026-01-01T00:00:00Z|not-an-id"),
                encode("+999999999-01-01T00:00:00Z|" + UUID.randomUUID()))) {
            assertThatThrownBy(() -> service.page(userId, null, cursor, 10))
                    .as(cursor)
                    .isInstanceOf(ApiException.class)
                    .hasMessage("The cursor is not valid");
        }
        assertThatThrownBy(() -> service.page(userId, null, null, 0)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.page(userId, null, null, 101)).isInstanceOf(ApiException.class);
    }

    @Test
    void theMigratedDatabaseTakesAResetOfAllAndRefusesAnUnknownScope() {
        String insert = "insert into usage_resets (id, user_id, scope, expires_at) values (?, ?, ?, now())";

        assertThat(jdbc.update(insert, UUID.randomUUID(), userId, "ALL")).isEqualTo(1);
        assertThatThrownBy(() -> jdbc.update(insert, UUID.randomUUID(), userId, "MONTH"))
                .hasMessageContaining("usage_resets_scope_check");
    }

    private static String encode(String text) {
        return Base64.getUrlEncoder().encodeToString(text.getBytes());
    }
}
