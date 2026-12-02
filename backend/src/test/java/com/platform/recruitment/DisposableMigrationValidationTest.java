package com.platform.recruitment;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.MigrationInfo;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import javax.sql.DataSource;
import org.postgresql.ds.PGSimpleDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.UUID;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * Explicit smoke validation for a user-created disposable PostgreSQL database.
 * The test is disabled unless invoked with the secure local helper script.
 */
class DisposableMigrationValidationTest {

    @Test
    @EnabledIfEnvironmentVariable(named = "MIDCV_MIGRATION_TEST_MODE", matches = "FRESH|UPGRADE")
    void migrationsReachV45AndHibernateValidatesTheMappedSchema() {
        String mode = requiredEnvironment("MIDCV_MIGRATION_TEST_MODE");
        DataSource dataSource = createDataSource();
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        UUID userId = UUID.randomUUID();
        UUID candidateId = UUID.randomUUID();
        UUID cvId = UUID.randomUUID();
        String preservedQuery = "SELECT u.id, u.email, u.password_hash, u.role, p.full_name, p.bio, "
                + "c.id AS cv_id, c.title, c.raw_text, v.id AS version_id, v.version_number, "
                + "v.raw_text_content, v.structured_json_content FROM users u "
                + "JOIN candidate_profiles p ON p.user_id=u.id JOIN cvs c ON c.candidate_id=p.id "
                + "JOIN cv_versions v ON v.cv_id=c.id WHERE u.id=?";
        List<Map<String, Object>> before = null;

        if ("UPGRADE".equals(mode)) {
            Flyway.configure()
                    .dataSource(dataSource)
                    .locations("classpath:db/migration")
                    .target(MigrationVersion.fromVersion("20"))
                    .load()
                    .migrate();
            assertCurrentVersion(dataSource, "20");
            jdbc.update("INSERT INTO users(id,email,password_hash,role) VALUES (?,?,?,'CANDIDATE')",
                    userId, "migration-" + userId + "@example.test", "non-login-fixture");
            jdbc.update("INSERT INTO candidate_profiles(id,user_id,full_name,bio) VALUES (?,?,?,?)",
                    candidateId, userId, "Preserved Candidate", "Pre-V21 business record");
            jdbc.update("INSERT INTO cvs(id,candidate_id,title,creation_path,raw_text) VALUES (?,?,?,'BUILDER',?)",
                    cvId, candidateId, "Legacy CV", "Original legacy CV text");
            jdbc.update("INSERT INTO cv_versions(id,cv_id,version_number,title,raw_text_content,structured_json_content) "
                            + "VALUES (?,?,1,?,?,?)", UUID.randomUUID(), cvId, "Legacy CV",
                    "Original legacy CV text", "{\"summary\":{\"text\":\"Preserve me\"}}");
            before = jdbc.queryForList(preservedQuery, userId);
            assertEquals(1, before.size());
        }

        try (ConfigurableApplicationContext context = new SpringApplicationBuilder(RecruitmentApplication.class)
                .web(WebApplicationType.SERVLET)
                .properties(
                        "spring.datasource.url=" + requiredEnvironment("DATABASE_URL"),
                        "spring.datasource.username=" + requiredEnvironment("DATABASE_USERNAME"),
                        "spring.datasource.password=" + requiredEnvironment("DATABASE_PASSWORD"),
                        "spring.flyway.enabled=true",
                        "spring.flyway.validate-on-migrate=true",
                        "spring.jpa.hibernate.ddl-auto=validate",
                        "app.worker-enabled=false",
                        "spring.main.banner-mode=off",
                        "server.port=0",
                        "app.admin.bootstrap.email=")
                .run()) {
            assertNotNull(context.getBean(EntityManagerFactory.class));
        }

        assertCurrentVersion(dataSource, "45");
        if (before != null) {
            assertEquals(before, jdbc.queryForList(preservedQuery, userId),
                    "V20 business identities and CV content must survive the upgrade unchanged");
        }
    }

    private static DataSource createDataSource() {
        PGSimpleDataSource dataSource = new PGSimpleDataSource();
        dataSource.setURL(requiredEnvironment("DATABASE_URL"));
        dataSource.setUser(requiredEnvironment("DATABASE_USERNAME"));
        dataSource.setPassword(requiredEnvironment("DATABASE_PASSWORD"));
        return dataSource;
    }

    private static String requiredEnvironment(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing required local environment variable: " + name);
        }
        return value;
    }

    private static void assertCurrentVersion(DataSource dataSource, String expectedVersion) {
        MigrationInfo current = Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load()
                .info()
                .current();
        assertNotNull(current, "Flyway must report an applied migration");
        assertEquals(expectedVersion, current.getVersion().getVersion());
    }
}
