package com.duckutils.core.config;

import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.repositories.FeatureFlagRepository;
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

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** All migrations on a clean Postgres, then the flag table; skipped without Docker. */
@DataJpaTest(properties = {"spring.config.name=feature-flag-migration-test", "spring.jpa.hibernate.ddl-auto=none"})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers(disabledWithoutDocker = true)
class FeatureFlagMigrationTest {

    @SpringBootConfiguration(proxyBeanMethods = false)
    @EntityScan("com.duckutils.featureflag")
    @EnableJpaRepositories("com.duckutils.featureflag.repositories")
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
    FeatureFlagRepository flags;
    @Autowired
    JdbcTemplate jdbc;

    @Test
    void herdrChatIsSeededOff() {
        FeatureFlag herdr = flags.findByKey("herdr_chat").orElseThrow();

        assertThat(herdr.isEnabled()).isFalse();
        assertThat(herdr.getDescription()).isNotBlank();
        assertThat(herdr.getUpdatedBy()).isNull();
        assertThat(herdr.getUpdatedAt()).isNotNull();
    }

    @Test
    void browserToolsIsSeededOff() {
        FeatureFlag browserTools = flags.findByKey("browser_tools").orElseThrow();

        assertThat(browserTools.isEnabled()).isFalse();
        assertThat(browserTools.getDescription()).isNotBlank();
        assertThat(browserTools.getUpdatedBy()).isNull();
    }

    @Test
    void everyFlagOfTheEnumHasASeededRowAndNoOtherRowExists() {
        // V21 seeded the row of the claude agent flag as "herdr_chat". The data file
        // 20261226_rename_herdr_chat_to_claude_agent.sql renames it by hand, so on a fresh database the
        // enum key claude_agent is still stored as herdr_chat. V21 is already applied and is not edited.
        List<String> seeded = flags.findAll().stream()
                .map(FeatureFlag::getKey)
                .map(key -> key.equals("herdr_chat") ? FeatureFlagKey.CLAUDE_AGENT.getText() : key)
                .sorted().toList();

        // prompt_cache is added by a data file that is run by hand, not by a migration
        List<String> known = Arrays.stream(FeatureFlagKey.values())
                .filter(key -> key != FeatureFlagKey.PROMPT_CACHE)
                .map(FeatureFlagKey::getText).sorted().toList();

        assertThat(seeded).isEqualTo(known);
    }

    @Test
    void v23IsTheLastMigrationAndBothFlagsAreSeeded() {
        Integer lastVersion = jdbc.queryForObject(
                "SELECT max(version::int) FROM flyway_schema_history WHERE success", Integer.class);

        assertThat(lastVersion).isEqualTo(23);
        assertThat(flags.count()).isEqualTo(2);
    }

    @Test
    void seededFlagsAreForAllWithNoUsers() {
        assertThat(flags.findAll()).allSatisfy(flag -> {
            assertThat(flag.getAudience()).isEqualTo(FeatureFlagAudience.ALL);
            assertThat(flag.getUserIds()).isEmpty();
        });
    }

    @Test
    void theUsersOfAFlagAreStoredAndLeaveWithTheUserOrTheFlag() {
        UUID bob = UUID.randomUUID();
        UUID cat = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, email, password_hash) VALUES (?, ?, 'unused')", bob, bob + "@example.invalid");
        jdbc.update("INSERT INTO users (id, email, password_hash) VALUES (?, ?, 'unused')", cat, cat + "@example.invalid");
        FeatureFlag herdr = flags.findByKey("herdr_chat").orElseThrow();
        herdr.setAudience(FeatureFlagAudience.ONLY_LISTED);
        herdr.setUserIds(new HashSet<>(Set.of(bob, cat)));
        flags.saveAndFlush(herdr);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM feature_flag_users", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject(
                "SELECT audience FROM feature_flags WHERE flag_key = 'herdr_chat'", String.class)).isEqualTo("ONLY_LISTED");

        // a deleted user leaves the list; a deleted flag takes its list with it
        jdbc.update("DELETE FROM users WHERE id = ?", bob);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM feature_flag_users", Integer.class)).isEqualTo(1);
        jdbc.update("DELETE FROM feature_flags WHERE flag_key = 'herdr_chat'");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM feature_flag_users", Integer.class)).isZero();
    }

    @Test
    void anAudienceOutsideTheThreeIsRefused() {
        assertThatThrownBy(() -> jdbc.update("UPDATE feature_flags SET audience = 'NOBODY'"))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    void aNewFlagIsOffByDefault() {
        jdbc.update("INSERT INTO feature_flags (flag_key, description) VALUES ('another', 'test')");

        assertThat(flags.findByKey("another").orElseThrow().isEnabled()).isFalse();
    }

    @Test
    void theKeyIsUnique() {
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO feature_flags (flag_key, description) VALUES ('herdr_chat', 'again')"))
                .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
    }
}
