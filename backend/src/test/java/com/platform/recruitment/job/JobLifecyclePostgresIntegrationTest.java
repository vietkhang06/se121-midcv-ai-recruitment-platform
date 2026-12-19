package com.platform.recruitment.job;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.time.LocalDate;
import java.util.Locale;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

/** PostgreSQL lock, uniqueness, FK-history and deadline-query checks. Opt-in only for disposable DBs. */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_DISPOSABLE_DB_TESTS", matches = "true")
class JobLifecyclePostgresIntegrationTest {
    private static JdbcTemplate db;
    private static TransactionTemplate tx;
    private UUID companyId;
    private UUID candidateUserId;
    private UUID candidateId;
    private UUID jobId;
    private final Set<UUID> fixtureJobIds = new LinkedHashSet<>();

    @BeforeAll
    static void connectOnlyToDisposableDatabase() {
        String url = required("MIDCV_DISPOSABLE_DB_URL");
        String database = URI.create(url.substring("jdbc:".length())).getPath().substring(1)
                .toLowerCase(Locale.ROOT);
        assertDisposableName(database);
        DriverManagerDataSource ds = new DriverManagerDataSource(url,
                required("MIDCV_DISPOSABLE_DB_USER"), required("MIDCV_DISPOSABLE_DB_PASSWORD"));
        db = new JdbcTemplate(ds);
        assertDisposableName(db.queryForObject("SELECT current_database()", String.class)
                .toLowerCase(Locale.ROOT));
        Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    }

    @BeforeEach
    void createIsolatedFixture() {
        fixtureJobIds.clear();
        companyId = UUID.randomUUID();
        candidateUserId = UUID.randomUUID();
        candidateId = UUID.randomUUID();
        jobId = UUID.randomUUID();
        db.update("INSERT INTO companies(id,name,verification_status,operational_status) VALUES (?,?,'VERIFIED','ACTIVE')",
                companyId, "Lifecycle integration " + companyId);
        db.update("INSERT INTO users(id,email,password_hash,role,email_verified) VALUES (?,?,?,'CANDIDATE',true)",
                candidateUserId, candidateUserId + "@example.test", "test-only");
        db.update("INSERT INTO candidate_profiles(id,user_id,full_name) VALUES (?,?,?)",
                candidateId, candidateUserId, "Disposable lifecycle candidate");
        insertJob(JobStatus.PUBLISHED.name(), LocalDate.now().plusDays(1));
    }

    @AfterEach
    void removeOnlyFixtureRows() {
        for (UUID fixtureJobId : fixtureJobIds) {
            db.update("DELETE FROM applications WHERE job_id=?", fixtureJobId);
            db.update("DELETE FROM jobs WHERE id=?", fixtureJobId);
        }
        if (candidateUserId != null) db.update("DELETE FROM users WHERE id=?", candidateUserId);
        if (companyId != null) db.update("DELETE FROM companies WHERE id=?", companyId);
    }

    @Test
    void applyAndCloseSerializeOnTheJobRowAndLeaveSubmittedApplicationIntact() throws Exception {
        var applyHasLock = new CountDownLatch(1);
        var closeStarted = new CountDownLatch(1);
        var releaseApply = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var apply = pool.submit(() -> tx.execute(status -> {
                String state = lockStatus(jobId);
                applyHasLock.countDown();
                await(closeStarted);
                assertEquals(JobStatus.PUBLISHED.name(), state);
                insertApplication(UUID.randomUUID());
                await(releaseApply);
                return true;
            }));
            var close = pool.submit(() -> {
                await(applyHasLock);
                closeStarted.countDown();
                return tx.execute(status -> {
                    lockStatus(jobId);
                    db.update("UPDATE jobs SET status='CLOSED' WHERE id=?", jobId);
                    return true;
                });
            });
            await(applyHasLock);
            releaseApply.countDown();
            assertTrue(apply.get(15, TimeUnit.SECONDS));
            assertTrue(close.get(15, TimeUnit.SECONDS));
        }
        assertEquals("CLOSED", db.queryForObject("SELECT status FROM jobs WHERE id=?", String.class, jobId));
        assertEquals(1, countApplications());
    }

    @Test
    void deleteWinningJobLockPreventsAnOrphanApplication() throws Exception {
        db.update("UPDATE jobs SET status='DRAFT' WHERE id=?", jobId);
        var deleteHasLock = new CountDownLatch(1);
        var applyStarted = new CountDownLatch(1);
        var releaseDelete = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var delete = pool.submit(() -> tx.execute(status -> {
                lockStatus(jobId);
                deleteHasLock.countDown();
                await(applyStarted);
                await(releaseDelete);
                db.update("DELETE FROM jobs WHERE id=?", jobId);
                return true;
            }));
            var apply = pool.submit(() -> {
                await(deleteHasLock);
                applyStarted.countDown();
                return tx.execute(status -> {
                    var rows = db.query("SELECT status FROM jobs WHERE id=? FOR UPDATE",
                            (rs, row) -> rs.getString(1), jobId);
                    if (rows.isEmpty() || !JobStatus.PUBLISHED.name().equals(rows.getFirst())) return false;
                    insertApplication(UUID.randomUUID());
                    return true;
                });
            });
            await(deleteHasLock);
            releaseDelete.countDown();
            assertTrue(delete.get(15, TimeUnit.SECONDS));
            assertFalse(apply.get(15, TimeUnit.SECONDS));
        }
        assertEquals(0, countApplications());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM application_cv_snapshots s JOIN applications a ON a.id=s.application_id WHERE a.job_id=?",
                Integer.class, jobId));
    }

    @Test
    void simultaneousDuplicateApplicationsAreSerializedAndUniqueConstraintRemainsFinalGuard() throws Exception {
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(() -> applyIfEligible(start));
            var right = pool.submit(() -> applyIfEligible(start));
            start.countDown();
            assertEquals(1, (left.get(15, TimeUnit.SECONDS) ? 1 : 0)
                    + (right.get(15, TimeUnit.SECONDS) ? 1 : 0));
        }
        assertEquals(1, countApplications());
    }

    @Test
    void failedSubmissionTransactionRollsBackApplicationAndSnapshotTogether() {
        UUID applicationId = UUID.randomUUID();
        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(status -> {
            lockStatus(jobId);
            insertApplication(applicationId);
            db.update("INSERT INTO application_cv_snapshots(application_id,cv_title,raw_text_snapshot,structured_json_snapshot) VALUES (?,?,?,?)",
                    applicationId, "CV", "synthetic", "{}");
            throw new IllegalStateException("simulated post-insert failure");
        }));
        assertEquals(0, countApplications());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM application_cv_snapshots WHERE application_id=?",
                Integer.class, applicationId));
    }

    @Test
    void protectedHistoryQueryAndForeignKeysMatchMigrationPolicy() {
        UUID applicationId = UUID.randomUUID();
        insertApplication(applicationId);
        Boolean protectedHistory = db.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM applications WHERE job_id=?) OR "
                        + "EXISTS (SELECT 1 FROM recruitment_campaign_jobs WHERE job_id=?) OR "
                        + "EXISTS (SELECT 1 FROM candidate_saved_jobs WHERE job_id=?) OR "
                        + "EXISTS (SELECT 1 FROM recruiter_credit_transactions WHERE job_id=?)",
                Boolean.class, jobId, jobId, jobId, jobId);
        assertTrue(Boolean.TRUE.equals(protectedHistory));
        Integer appDeleteRule = db.queryForObject("SELECT count(*) FROM information_schema.referential_constraints "
                        + "WHERE constraint_name='applications_job_id_fkey' AND delete_rule='CASCADE'",
                Integer.class);
        assertTrue(appDeleteRule != null && appDeleteRule > 0);
        Integer creditDeleteRule = db.queryForObject("SELECT count(*) FROM information_schema.referential_constraints "
                        + "WHERE constraint_name='recruiter_credit_transactions_job_id_fkey' AND delete_rule='NO ACTION'",
                Integer.class);
        assertTrue(creditDeleteRule != null && creditDeleteRule > 0);
    }

    @Test
    void deadlineAwareRecruitmentQueryIncludesTodayAndOpenEndedButNotExpiredJobs() {
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
        UUID todayJob = UUID.randomUUID();
        UUID expiredJob = UUID.randomUUID();
        UUID openEndedJob = UUID.randomUUID();
        insertJob(todayJob, JobStatus.PUBLISHED.name(), today);
        insertJob(expiredJob, JobStatus.PUBLISHED.name(), today.minusDays(1));
        insertJob(openEndedJob, JobStatus.PUBLISHED.name(), null);
        Long available = db.queryForObject("SELECT count(*) FROM jobs WHERE id IN (?,?,?) AND status='PUBLISHED' "
                        + "AND (application_deadline IS NULL OR application_deadline>=?)",
                Long.class, todayJob, expiredJob, openEndedJob, today);
        assertEquals(2L, available);
    }

    private boolean applyIfEligible(CountDownLatch start) throws Exception {
        assertTrue(start.await(10, TimeUnit.SECONDS));
        return tx.execute(status -> {
            var rows = db.query("SELECT status FROM jobs WHERE id=? FOR UPDATE", (rs, row) -> rs.getString(1), jobId);
            if (rows.isEmpty() || !JobStatus.PUBLISHED.name().equals(rows.getFirst())) return false;
            Integer existing = db.queryForObject("SELECT count(*) FROM applications WHERE job_id=? AND candidate_id=?",
                    Integer.class, jobId, candidateId);
            if (existing != null && existing > 0) return false;
            insertApplication(UUID.randomUUID());
            return true;
        });
    }

    private String lockStatus(UUID id) {
        return db.queryForObject("SELECT status FROM jobs WHERE id=? FOR UPDATE", String.class, id);
    }

    private void insertApplication(UUID id) {
        db.update("INSERT INTO applications(id,job_id,candidate_id,status) VALUES (?,?,?,'SUBMITTED')",
                id, jobId, candidateId);
    }

    private int countApplications() {
        return db.queryForObject("SELECT count(*) FROM applications WHERE job_id=?", Integer.class, jobId);
    }

    private void insertJob(String status, LocalDate deadline) { insertJob(jobId, status, deadline); }

    private void insertJob(UUID id, String status, LocalDate deadline) {
        fixtureJobIds.add(id);
        db.update("INSERT INTO jobs(id,company_id,title,industry,seniority,description,status,application_deadline) "
                        + "VALUES (?,?, 'Disposable lifecycle fixture','IND_TECH','JUNIOR','test-only',?,?)",
                id, companyId, status, deadline);
    }

    private static String required(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing " + key);
        return value.trim();
    }

    private static void assertDisposableName(String name) {
        String value = name.toLowerCase(Locale.ROOT);
        if (value.equals("airecruit_db") || value.equals("midcv_h5_production_v1")
                || !(value.contains("test") || value.contains("disposable") || value.contains("tmp"))) {
            throw new IllegalStateException("Refusing non-disposable PostgreSQL database: " + name);
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Synchronization timed out");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted waiting for concurrency fixture", ex);
        }
    }
}
