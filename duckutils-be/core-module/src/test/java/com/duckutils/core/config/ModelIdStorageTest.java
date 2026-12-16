package com.duckutils.core.config;

import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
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

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** A model id with a slash, such as claude/claude-opus, is stored as it is; skipped without Docker. */
@DataJpaTest(properties = {"spring.config.name=model-id-storage-test", "spring.jpa.hibernate.ddl-auto=none"})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers(disabledWithoutDocker = true)
class ModelIdStorageTest {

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
    AgentConversationMessageRepository messages;
    @Autowired
    JdbcTemplate jdbc;

    @Test
    void aModelIdWithASlashIsStoredAndReadBack() {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        jdbc.update("insert into users (id, email, password_hash) values (?, ?, ?)", userId, userId + "@example.invalid", "unused");
        jdbc.update("insert into agent_conversations (id, user_id) values (?, ?)", conversationId, userId);

        AgentConversationMessage reply = new AgentConversationMessage();
        reply.setId(UUID.randomUUID());
        reply.setAgentConversationId(conversationId);
        reply.setRole(MessageRole.ASSISTANT);
        reply.setStatus(MessageStatus.COMPLETED);
        reply.setModelId("claude/claude-opus");
        messages.saveAndFlush(reply);

        assertThat(messages.findById(reply.getId()).orElseThrow().getModelId()).isEqualTo("claude/claude-opus");
    }
}
