package com.platform.recruitment;

import com.platform.recruitment.billing.BillingCompanyPermissions;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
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
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Explicit smoke validation for a user-created disposable PostgreSQL database.
 * The test is disabled unless invoked with the secure local helper script.
 */
class DisposableMigrationValidationTest {

    @Test
    @EnabledIfEnvironmentVariable(named = "MIDCV_MIGRATION_TEST_MODE", matches = "FRESH|UPGRADE")
    void migrationsReachV57AndHibernateValidatesTheMappedSchema() throws Exception {
        String mode = requiredEnvironment("MIDCV_MIGRATION_TEST_MODE");
        DataSource dataSource = createDataSource();
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        UUID userId = UUID.randomUUID();
        UUID candidateId = UUID.randomUUID();
        UUID cvId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        String preservedQuery = "SELECT u.id, u.email, u.password_hash, u.role, p.full_name, p.bio, "
                + "c.id AS cv_id, c.title, c.raw_text, v.id AS version_id, v.version_number, "
                + "v.raw_text_content, v.structured_json_content FROM users u "
                + "JOIN candidate_profiles p ON p.user_id=u.id JOIN cvs c ON c.candidate_id=p.id "
                + "JOIN cv_versions v ON v.cv_id=c.id WHERE u.id=?";
        UUID walletWithoutSource = UUID.randomUUID();
        UUID walletWithSource = UUID.randomUUID();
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
            Flyway.configure().dataSource(dataSource).locations("classpath:db/migration")
                    .target(MigrationVersion.fromVersion("51")).load().migrate();
            jdbc.update("INSERT INTO companies(id,name) VALUES (?,?),(?,?)",
                    walletWithoutSource, "Wallet without history", walletWithSource, "Wallet with history");
            jdbc.update("INSERT INTO recruiter_wallets(company_id,credits) VALUES (?,37),(?,61)",
                    walletWithoutSource, walletWithSource);
            jdbc.update("INSERT INTO recruiter_credit_transactions"
                            + "(id,company_id,actor_id,delta,balance_after,reason) VALUES (?,?,?,?,?,?)",
                    UUID.randomUUID(), walletWithSource, userId, 61, 61, "Legacy grant");

            UUID companyId = UUID.randomUUID();
            jdbc.update("INSERT INTO companies(id,name) VALUES (?,?)", companyId, "Legacy employer");
            jdbc.update("INSERT INTO jobs(id,company_id,title,industry,seniority,description,min_salary,max_salary,salary_currency) "
                    + "VALUES (?,?,?,?,?,?,?,?,?)", jobId, companyId, "Legacy JD", "Technology", "JUNIOR",
                    "Legacy compensation fixture", 0, 1250.25, "USD");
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
            assertPromotedJobsSortBeforePagination(jdbc,
                    context.getBean(com.platform.recruitment.job.JobService.class));
            assertBillingPermissionIsScopedAndAudited(jdbc,
                    context.getBean(BillingCompanyPermissions.class));

        }

        assertCurrentVersion(dataSource, "57");
        var taxonomy = new com.platform.recruitment.taxonomy.TaxonomyService(jdbc);
        taxonomy.refresh();
        assertEquals("Spring Framework", taxonomy.lookup("Spring Framework").orElseThrow().canonicalName());
        assertEquals("Pgvector", taxonomy.lookup("pgvector").orElseThrow().canonicalName());
        assertEquals("RESTful API", taxonomy.lookup("REST API").orElseThrow().canonicalName());
        assertEquals("API", taxonomy.lookup("Web APIs").orElseThrow().canonicalName());
        if (before != null) {
            var lots = jdbc.queryForList("SELECT company_id, remaining_amount, source_tx_id "
                    + "FROM recruiter_credit_lots WHERE company_id IN (?,?)", walletWithoutSource, walletWithSource);
            assertEquals(2, lots.size());
            assertEquals(37, lots.stream().filter(row -> walletWithoutSource.equals(row.get("company_id")))
                    .filter(row -> row.get("source_tx_id") == null).findFirst().orElseThrow().get("remaining_amount"));
            assertEquals(61, lots.stream().filter(row -> walletWithSource.equals(row.get("company_id")))
                    .filter(row -> row.get("source_tx_id") != null).findFirst().orElseThrow().get("remaining_amount"));

            var salary = jdbc.queryForMap("""
                    SELECT min_salary, max_salary, salary_currency, salary_period, salary_basis, salary_mode
                    FROM jobs WHERE id=?
                    """, jobId);
            assertEquals(new java.math.BigDecimal("0.00"), salary.get("min_salary"));
            assertEquals(new java.math.BigDecimal("1250.25"), salary.get("max_salary"));
            assertEquals("USD", salary.get("salary_currency"));
            assertEquals("MONTH", salary.get("salary_period"));
            assertEquals("UNSPECIFIED", salary.get("salary_basis"));
            org.junit.jupiter.api.Assertions.assertNull(salary.get("salary_mode"));
            assertEquals(before, jdbc.queryForList(preservedQuery, userId),
                    "V20 business identities and CV content must survive the upgrade unchanged");
        }
    }

    private static void assertPromotedJobsSortBeforePagination(JdbcTemplate jdbc,
            com.platform.recruitment.job.JobService jobs) {
        UUID company = UUID.randomUUID();
        UUID promoted = UUID.randomUUID();
        UUID newer = UUID.randomUUID();
        UUID expired = UUID.randomUUID();
        String query = "promotion-" + company;
        jdbc.update("INSERT INTO companies(id,name,verification_status,operational_status) "
                + "VALUES (?,?,'VERIFIED','ACTIVE')", company, query);
        jdbc.update("INSERT INTO jobs(id,company_id,title,industry,seniority,description,status,created_at,promoted_until) "
                        + "VALUES (?,?,?,'IND_TECH','JUNIOR','Java','PUBLISHED',now()-interval '3 days',now()+interval '1 day'),"
                        + "(?,?,?,'IND_TECH','JUNIOR','Java','PUBLISHED',now(),NULL),"
                        + "(?,?,?,'IND_TECH','JUNIOR','Java','PUBLISHED',now()-interval '1 day',now()-interval '1 hour')",
                promoted, company, "Older promoted", newer, company, "Newer organic", expired, company, "Expired promotion");
        var first = jobs.searchPublishedJobs(null, query, null, 0, 1, null, null);
        var second = jobs.searchPublishedJobs(null, query, null, 1, 1, null, null);
        var third = jobs.searchPublishedJobs(null, query, null, 2, 1, null, null);
        assertEquals(3, first.getTotalElements());
        assertEquals(promoted, first.getContent().getFirst().getId());
        assertEquals(newer, second.getContent().getFirst().getId());
        assertEquals(expired, third.getContent().getFirst().getId());
    }

    private static DataSource createDataSource() {
        PGSimpleDataSource dataSource = new PGSimpleDataSource();
        dataSource.setURL(requiredEnvironment("DATABASE_URL"));
        dataSource.setUser(requiredEnvironment("DATABASE_USERNAME"));
        dataSource.setPassword(requiredEnvironment("DATABASE_PASSWORD"));
        return dataSource;
    }

    private static void assertBillingPermissionIsScopedAndAudited(JdbcTemplate jdbc,
            BillingCompanyPermissions permissions) throws Exception {
        UUID company = UUID.randomUUID();
        UUID otherCompany = UUID.randomUUID();
        UUID manager = UUID.randomUUID();
        UUID recruiter = UUID.randomUUID();
        var admin = User.builder().role(Role.ADMIN).build();
        admin.setId(UUID.randomUUID());
        for (UUID companyId : List.of(company, otherCompany)) {
            jdbc.update("INSERT INTO companies(id,name) VALUES (?,?)", companyId, "Billing policy fixture");
        }
        for (UUID userId : List.of(manager, recruiter, admin.getId())) {
            jdbc.update("INSERT INTO users(id,email,password_hash,role) VALUES (?,?,?,?)",
                    userId, userId + "@example.test", "non-login-fixture", userId.equals(admin.getId()) ? "ADMIN" : "HR");
        }
        for (UUID member : List.of(manager, recruiter)) {
            jdbc.update("INSERT INTO recruiter_profiles(id,user_id,company_id,full_name) VALUES (?,?,?,?)",
                    UUID.randomUUID(), member, company, "Billing fixture");
        }
        assertFalse(permissions.mayPurchase(company, manager));
        assertThrows(CustomException.class,
                () -> permissions.change(admin, otherCompany, manager, true, "Sai doanh nghiệp"));
        var missingAuditActor = User.builder().role(Role.ADMIN).build();
        missingAuditActor.setId(UUID.randomUUID());
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> permissions.change(missingAuditActor, company, manager, true, "Kiểm tra rollback nhật ký"));
        assertFalse(permissions.mayPurchase(company, manager));
        assertFalse(jdbc.queryForObject("SELECT billing_assignment_required FROM companies WHERE id=?",
                Boolean.class, company));
        Callable<Map<String, Object>> grant =
                () -> permissions.change(admin, company, manager, true, "Phân công kiểm thử");
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var result : executor.invokeAll(List.of(grant, grant), 10, TimeUnit.SECONDS)) {
                assertEquals(true, result.get().get("granted"));
            }
        }
        assertTrue(permissions.mayPurchase(company, manager));
        assertFalse(permissions.mayPurchase(company, recruiter));
        assertFalse(permissions.mayPurchase(otherCompany, manager));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM admin_audit_logs WHERE target_id=? AND action=?",
                Integer.class, company, "BILLING_MANAGER_GRANTED"));

        Callable<Map<String, Object>> revoke =
                () -> permissions.change(admin, company, manager, false, "Thu hồi kiểm thử");
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var result : executor.invokeAll(List.of(revoke, revoke), 10, TimeUnit.SECONDS)) {
                assertEquals(false, result.get().get("granted"));
            }
        }
        assertFalse(permissions.mayPurchase(company, manager));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM admin_audit_logs WHERE target_id=? AND action=?",
                Integer.class, company, "BILLING_MANAGER_REVOKED"));
        permissions.change(admin, company, manager, true, "Phân công lại");
        jdbc.update("UPDATE recruiter_profiles SET company_id=? WHERE user_id=?", otherCompany, manager);
        jdbc.update("UPDATE recruiter_profiles SET company_id=? WHERE user_id=?", company, manager);
        assertFalse(permissions.mayPurchase(company, manager));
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
