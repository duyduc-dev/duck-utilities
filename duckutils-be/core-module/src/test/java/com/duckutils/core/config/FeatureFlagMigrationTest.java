package com.duckutils.core.config;

import com.duckutils.featureflag.entities.FeatureFlag;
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
import java.util.List;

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
        List<String> seeded = flags.findAll().stream().map(FeatureFlag::getKey).sorted().toList();
        List<String> known = Arrays.stream(FeatureFlagKey.values()).map(FeatureFlagKey::getText).sorted().toList();

        assertThat(seeded).isEqualTo(known);
    }

    @Test
    void v21IsTheLastMigrationAndSeedsBothFlags() {
        Integer lastVersion = jdbc.queryForObject(
                "SELECT max(version::int) FROM flyway_schema_history WHERE success", Integer.class);

        assertThat(lastVersion).isEqualTo(21);
        assertThat(flags.count()).isEqualTo(2);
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
