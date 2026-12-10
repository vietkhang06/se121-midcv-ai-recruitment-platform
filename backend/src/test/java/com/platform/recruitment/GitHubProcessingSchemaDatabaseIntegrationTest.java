package com.platform.recruitment;

import com.platform.recruitment.event.Events;
import com.platform.recruitment.worker.JobQueue;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.net.URI;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Real disposable PostgreSQL-backed integration test for processing_jobs schema and JobQueue persistence.
 * Fails closed unless MIDCV_RUN_DISPOSABLE_DB_TESTS=true and target DB is an explicit disposable/test DB.
 */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_DISPOSABLE_DB_TESTS", matches = "true")
public class GitHubProcessingSchemaDatabaseIntegrationTest {

    private static final Set<String> FORBIDDEN_DB_NAMES = Set.of(
            "airecruit_db", "postgres", "prod", "production", "demo", "staging", "midcv", "midcv_prod"
    );

    private static JdbcTemplate jdbcTemplate;
    private static DataSourceTransactionManager txManager;

    private JobQueue jobQueue;
    private Events events;
    private UUID testOwnerId;
    private final List<UUID> createdJobIds = new ArrayList<>();
    private final List<UUID> createdUserIds = new ArrayList<>();

    @BeforeAll
    static void initDataSource() {
        String url = requireEnv("MIDCV_DISPOSABLE_DB_URL");
        String user = requireEnv("MIDCV_DISPOSABLE_DB_USER");
        String password = requireEnv("MIDCV_DISPOSABLE_DB_PASSWORD");

        assertSafeDisposableDbName(extractDbName(url), "JDBC URL");

        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(url);
        ds.setUsername(user);
        ds.setPassword(password);

        jdbcTemplate = new JdbcTemplate(ds);
        String actualDbName = jdbcTemplate.queryForObject("SELECT current_database()", String.class);
        assertSafeDisposableDbName(actualDbName, "current_database()");

        Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
        txManager = new DataSourceTransactionManager(ds);
    }

    private static String requireEnv(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing required environment variable for disposable DB test: " + name);
        }
        return value.trim();
    }

    private static String extractDbName(String jdbcUrl) {
        if (!jdbcUrl.startsWith("jdbc:postgresql://")) {
            throw new IllegalStateException("Unsupported JDBC URL scheme for disposable DB test");
        }
        URI uri = URI.create(jdbcUrl.substring("jdbc:".length()));
        String path = uri.getPath();
        if (path == null || path.length() <= 1) {
            throw new IllegalStateException("Missing database name in MIDCV_DISPOSABLE_DB_URL");
        }
        return path.substring(1).toLowerCase(Locale.ROOT);
    }

    private static void assertSafeDisposableDbName(String dbName, String source) {
        String normalized = dbName == null ? "" : dbName.trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty() || FORBIDDEN_DB_NAMES.contains(normalized)) {
            throw new IllegalStateException("Refusing to run destructive test fixtures against protected database ("
                    + source + "): " + normalized);
        }
        if (!normalized.contains("test") && !normalized.contains("disposable") && !normalized.contains("sandbox")) {
            throw new IllegalStateException("Disposable DB name must contain 'test', 'disposable', or 'sandbox' ("
                    + source + "): " + normalized);
        }
    }

    @BeforeEach
    void setUp() {
        events = new Events(jdbcTemplate, new com.fasterxml.jackson.databind.ObjectMapper());
        jobQueue = new JobQueue(jdbcTemplate, events, txManager);

        testOwnerId = UUID.randomUUID();
        jdbcTemplate.update(
                "INSERT INTO users(id, email, password_hash, role, account_plan, account_status, email_verified, is_active) VALUES (?, ?, 'hash', 'CANDIDATE', 'STANDARD', 'ACTIVE', true, true)",
                testOwnerId, "github-schema-" + testOwnerId + "@example.test");
        createdUserIds.add(testOwnerId);
    }

    @AfterEach
    void tearDown() {
        if (jdbcTemplate != null) {
            for (UUID id : createdJobIds) {
                jdbcTemplate.update("DELETE FROM job_events WHERE job_id = ?", id);
                jdbcTemplate.update("DELETE FROM processing_jobs WHERE id = ?", id);
            }
            createdJobIds.clear();
            for (UUID uid : createdUserIds) {
                jdbcTemplate.update("DELETE FROM users WHERE id = ?", uid);
            }
            createdUserIds.clear();
        }
    }

    @Test
    @DisplayName("DB Schema: Enqueuing GITHUB_ANALYSIS succeeds against migrated PostgreSQL schema")
    void testEnqueueGithubAnalysis_SucceedsAgainstPostgresSchema() {
        UUID candidateProfileId = UUID.randomUUID();

        UUID jobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);
        assertNotNull(jobId, "JobQueue.enqueue must return a valid UUID");
        createdJobIds.add(jobId);

        // Query the real database row to confirm persistence
        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT id, owner_id, kind, entity_id, state, step, progress FROM processing_jobs WHERE id = ?",
                jobId
        );

        assertEquals(jobId, row.get("id"));
        assertEquals(testOwnerId, row.get("owner_id"));
        assertEquals("GITHUB_ANALYSIS", row.get("kind"));
        assertEquals(candidateProfileId, row.get("entity_id"));
        assertEquals("QUEUED", row.get("state"));
        assertEquals(0, ((Number) row.get("progress")).intValue());
    }

    @Test
    @DisplayName("DB Schema: Claiming GITHUB_ANALYSIS job transitions state to RUNNING in PostgreSQL")
    void testClaimGithubAnalysisJob_TransitionsStateToRunning() {
        UUID candidateProfileId = UUID.randomUUID();
        UUID jobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);
        createdJobIds.add(jobId);

        UUID workerId = UUID.randomUUID();
        Optional<Map<String, Object>> claimed = jobQueue.claim(workerId);

        assertTrue(claimed.isPresent(), "JobQueue.claim must claim the available job");
        Map<String, Object> job = claimed.get();

        // If another job was in queue, let's verify our specific job state
        Map<String, Object> dbRow = jdbcTemplate.queryForMap(
                "SELECT state, locked_by FROM processing_jobs WHERE id = ?",
                jobId
        );
        assertEquals("RUNNING", dbRow.get("state"));
        assertNotNull(dbRow.get("locked_by"));
    }

    @Test
    @DisplayName("DB Deduplication: Repeated enqueue for same candidate profile returns existing active job without duplication")
    void testOneActiveJobIndex_PreventsDuplicateActiveJobs() {
        UUID candidateProfileId = UUID.randomUUID();

        // First enqueue
        UUID firstJobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);
        createdJobIds.add(firstJobId);

        // Second enqueue while first is still QUEUED
        UUID secondJobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);

        // Deduplication contract: Must return the existing active job ID
        assertEquals(firstJobId, secondJobId, "Subsequent enqueue for same candidate must return identical active job ID");

        // Verify exactly ONE record exists in processing_jobs for this entity
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM processing_jobs WHERE kind = 'GITHUB_ANALYSIS' AND entity_id = ? AND state IN ('QUEUED', 'RUNNING')",
                Integer.class,
                candidateProfileId
        );
        assertEquals(1, count, "Only exactly one active job must exist in PostgreSQL");
    }

    @Test
    @DisplayName("DB Schema: Existing job kinds (EXTRACT, MATCH) continue to be accepted")
    void testExistingJobKinds_ContinueToWork() {
        UUID extractEntity = UUID.randomUUID();
        UUID matchEntity = UUID.randomUUID();

        UUID extractJobId = jobQueue.enqueue(testOwnerId, "EXTRACT", extractEntity);
        UUID matchJobId = jobQueue.enqueue(testOwnerId, "MATCH", matchEntity);

        assertNotNull(extractJobId);
        assertNotNull(matchJobId);
        createdJobIds.add(extractJobId);
        createdJobIds.add(matchJobId);

        String extractKind = jdbcTemplate.queryForObject(
                "SELECT kind FROM processing_jobs WHERE id = ?",
                String.class,
                extractJobId
        );
        String matchKind = jdbcTemplate.queryForObject(
                "SELECT kind FROM processing_jobs WHERE id = ?",
                String.class,
                matchJobId
        );

        assertEquals("EXTRACT", extractKind);
        assertEquals("MATCH", matchKind);
    }

    @Test
    @DisplayName("DB Lifecycle: Completed job (SUCCEEDED) permits later manual sync with new job ID")
    void testTerminalState_AllowsSubsequentSync() {
        UUID candidateProfileId = UUID.randomUUID();
        UUID firstJobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);
        createdJobIds.add(firstJobId);

        UUID workerId = UUID.randomUUID();
        // Claim the job
        jobQueue.claim(workerId);

        // Complete the job (transitions to SUCCEEDED)
        jobQueue.complete(firstJobId, workerId);

        // Verify first job is SUCCEEDED
        String state = jdbcTemplate.queryForObject(
                "SELECT state FROM processing_jobs WHERE id = ?",
                String.class,
                firstJobId
        );
        assertEquals("SUCCEEDED", state);

        // Now perform a later manual sync
        UUID secondJobId = jobQueue.enqueue(testOwnerId, "GITHUB_ANALYSIS", candidateProfileId);
        createdJobIds.add(secondJobId);

        // Must produce a NEW job ID because the previous one reached terminal state
        assertNotEquals(firstJobId, secondJobId, "Subsequent sync after terminal state must create a new job ID");

        // Verify there are now two jobs for this candidate profile, one SUCCEEDED and one QUEUED
        Integer totalCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM processing_jobs WHERE kind = 'GITHUB_ANALYSIS' AND entity_id = ?",
                Integer.class,
                candidateProfileId
        );
        assertEquals(2, totalCount);
    }
}
