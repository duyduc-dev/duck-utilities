package com.duckutils.core.config;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;

/** A database that already ran up to V21 and holds flags: V22 keeps them and makes them for everyone. Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
class FeatureFlagAudienceUpgradeTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(
            DockerImageName.parse("pgvector/pgvector:pg18").asCompatibleSubstituteFor("postgres"))
            // where this image keeps its data
            .withTmpFs(java.util.Map.of("/var/lib/postgresql", "rw"));

    @Test
    void flagsOfV21BecomeForAllAndKeepTheirSwitch() {
        DriverManagerDataSource dataSource = new DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // a developer database at V21: one flag turned on by hand, and one made by hand
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target("21").load().migrate();
        jdbc.update("UPDATE feature_flags SET enabled = TRUE WHERE flag_key = 'herdr_chat'");
        jdbc.update("INSERT INTO feature_flags (flag_key, enabled, description) VALUES ('made_by_hand', TRUE, 'x')");

        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();

        assertThat(jdbc.queryForList("SELECT flag_key FROM feature_flags WHERE audience = 'ALL' ORDER BY flag_key", String.class))
                .containsExactly("browser_tools", "herdr_chat", "made_by_hand");
        assertThat(jdbc.queryForObject("SELECT enabled FROM feature_flags WHERE flag_key = 'herdr_chat'", Boolean.class)).isTrue();
        assertThat(jdbc.queryForObject("SELECT enabled FROM feature_flags WHERE flag_key = 'browser_tools'", Boolean.class)).isFalse();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM feature_flag_users", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success", Integer.class))
                .isEqualTo(22);
    }
}
