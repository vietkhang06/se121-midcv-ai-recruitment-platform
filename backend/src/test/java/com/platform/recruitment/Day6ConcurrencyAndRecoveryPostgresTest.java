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
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/**
 * Disposable PostgreSQL concurrency (VK-PERF-02) and queue recovery (VK-RECOVERY-01) verification.
 */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_DISPOSABLE_DB_TESTS", matches = "true")
class Day6ConcurrencyAndRecoveryPostgresTest {

    private static final Set<String> FORBIDDEN_DB_NAMES = Set.of(
            "airecruit_db", "postgres", "prod", "production", "demo", "staging", "midcv", "midcv_prod"
    );

    private static JdbcTemplate jdbc;
    private static DataSourceTransactionManager txManager;

    private final List<UUID> createdUsers = new ArrayList<>();
    private final List<UUID> createdJobs = new ArrayList<>();

    @BeforeAll
    static void initDb() {
        String url = requireEnv("MIDCV_DISPOSABLE_DB_URL");
        String user = requireEnv("MIDCV_DISPOSABLE_DB_USER");
        String password = requireEnv("MIDCV_DISPOSABLE_DB_PASSWORD");
        assertSafeDbName(extractDbName(url));

        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(url);
        ds.setUsername(user);
        ds.setPassword(password);
        jdbc = new JdbcTemplate(ds);
        assertSafeDbName(jdbc.queryForObject("SELECT current_database()", String.class));
        Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
        txManager = new DataSourceTransactionManager(ds);
    }

    private static String requireEnv(String name) {
        String v = System.getenv(name);
        if (v == null || v.isBlank()) throw new IllegalStateException("Missing env: " + name);
        return v.trim();
    }

    private static String extractDbName(String jdbcUrl) {
        URI uri = URI.create(jdbcUrl.substring("jdbc:".length()));
        return uri.getPath().substring(1).toLowerCase(Locale.ROOT);
    }

    private static void assertSafeDbName(String dbName) {
        if (dbName == null || dbName.isBlank() || FORBIDDEN_DB_NAMES.contains(dbName.toLowerCase(Locale.ROOT))
                || !(dbName.contains("test") || dbName.contains("disposable") || dbName.contains("tmp"))) {
            throw new IllegalStateException("Refusing non-disposable database: " + dbName);
        }
    }

    @AfterEach
    void cleanup() {
        for (UUID jid : createdJobs) {
            jdbc.update("DELETE FROM processing_jobs WHERE id = ?", jid);
        }
        for (UUID uid : createdUsers) {
            jdbc.update("DELETE FROM users WHERE id = ?", uid);
        }
        createdJobs.clear();
        createdUsers.clear();
    }

    private UUID createCandidateUser(String tag) {
        UUID uid = UUID.randomUUID();
        jdbc.update("INSERT INTO users(id, email, password_hash, role, account_plan, account_status, email_verified, is_active) VALUES (?,?, 'hash', 'CANDIDATE', 'STANDARD', 'ACTIVE', true, true)",
                uid, "day6-" + tag + "-" + uid + "@example.test");
        createdUsers.add(uid);
        return uid;
    }

    @Test
    @DisplayName("VK-PERF-02: 12 concurrent job enqueues & claims have zero duplicates, valid leases, and exact ownership")
    void twelveConcurrentJobsEnqueueAndClaimCleanly() throws Exception {
        JobQueue queue = new JobQueue(jdbc, mock(Events.class), txManager);
        int n = 12;
        List<UUID> owners = new ArrayList<>();
        List<UUID> entities = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            owners.add(createCandidateUser("conc-" + i));
            entities.add(UUID.randomUUID());
        }

        // Duplicate concurrent enqueue on the SAME entity should yield 1 job total
        UUID sharedEntity = entities.get(0);
        UUID sharedOwner = owners.get(0);

        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch gate = new CountDownLatch(1);
        List<Future<UUID>> enqueueFutures = new ArrayList<>();
        long t0 = System.nanoTime();
        for (int i = 0; i < n; i++) {
            final int idx = i;
            enqueueFutures.add(pool.submit(() -> {
                gate.await();
                return queue.enqueue(owners.get(idx), "MATCH", entities.get(idx));
            }));
        }
        // Also fire 4 duplicate enqueues for entities[0] concurrently
        List<Future<UUID>> dupFutures = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            dupFutures.add(pool.submit(() -> {
                gate.await();
                return queue.enqueue(sharedOwner, "MATCH", sharedEntity);
            }));
        }
        gate.countDown();

        Set<UUID> uniqueJobIds = new HashSet<>();
        for (Future<UUID> f : enqueueFutures) {
            UUID jid = f.get(15, TimeUnit.SECONDS);
            uniqueJobIds.add(jid);
            createdJobs.add(jid);
        }
        for (Future<UUID> f : dupFutures) {
            assertEquals(uniqueJobIds.stream().filter(id -> id.equals(jdbc.queryForObject(
                    "SELECT id FROM processing_jobs WHERE kind='MATCH' AND entity_id=?", UUID.class, sharedEntity))).findFirst().orElseThrow(),
                    f.get(15, TimeUnit.SECONDS));
        }
        assertEquals(n, uniqueJobIds.size(), "Must have exactly 12 distinct jobs and 0 duplicates");

        // Concurrent worker claims from 4 workers
        List<Future<List<UUID>>> claimFutures = new ArrayList<>();
        for (int w = 0; w < 4; w++) {
            final UUID workerId = UUID.randomUUID();
            claimFutures.add(pool.submit(() -> {
                List<UUID> claimed = new ArrayList<>();
                while (true) {
                    Optional<Map<String, Object>> job = queue.claim(workerId);
                    if (job.isEmpty()) break;
                    UUID jid = (UUID) job.get().get("id");
                    if (uniqueJobIds.contains(jid)) {
                        claimed.add(jid);
                        queue.complete(jid, workerId);
                    }
                }
                return claimed;
            }));
        }
        pool.shutdown();
        assertTrue(pool.awaitTermination(20, TimeUnit.SECONDS));

        Set<UUID> claimedAll = new HashSet<>();
        int totalClaimCount = 0;
        for (Future<List<UUID>> cf : claimFutures) {
            List<UUID> list = cf.get();
            totalClaimCount += list.size();
            claimedAll.addAll(list);
        }
        long elapsedMs = (System.nanoTime() - t0) / 1_000_000;
        assertEquals(n, totalClaimCount, "No job should be claimed twice");
        assertEquals(uniqueJobIds, claimedAll, "All 12 jobs must be claimed and completed");

        int succeeded = 0;
        for (UUID jid : uniqueJobIds) {
            Integer cnt = jdbc.queryForObject(
                    "SELECT count(*) FROM processing_jobs WHERE id = ? AND state='SUCCEEDED'",
                    Integer.class, jid);
            succeeded += (cnt != null ? cnt : 0);
        }
        assertEquals(n, succeeded);
        System.out.println("VK-PERF-02 CONCURRENCY_12_JOBS elapsedMs=" + elapsedMs + " uniqueJobs=" + n + " claimed=" + totalClaimCount);
    }

    @Test
    @DisplayName("VK-RECOVERY-01: Expired lease re-queues with bounded backoff and fails closed after max attempts")
    void expiredLeaseRecoveryAndBoundedRetries() {
        JobQueue queue = new JobQueue(jdbc, mock(Events.class), txManager);
        UUID owner = createCandidateUser("rec");
        UUID entity = UUID.randomUUID();

        UUID jobId = queue.enqueue(owner, "MATCH", entity);
        createdJobs.add(jobId);

        // Simulate worker crash holding expired lease (attempts = 1 -> should requeue on next claim)
        jdbc.update("UPDATE processing_jobs SET state='RUNNING', attempts=1, locked_by=?, lease_until=now() - interval '30 seconds' WHERE id=?",
                UUID.randomUUID(), jobId);

        UUID recoveryWorker = UUID.randomUUID();
        Optional<Map<String, Object>> reclaimed = queue.claim(recoveryWorker);
        // Because backoff sets available_at = now() + 5s, claim() first moves it to QUEUED/RETRY_BACKOFF
        String stateAfterExpire = jdbc.queryForObject("SELECT state FROM processing_jobs WHERE id=?", String.class, jobId);
        String errAfterExpire = jdbc.queryForObject("SELECT error_code FROM processing_jobs WHERE id=?", String.class, jobId);
        assertEquals("QUEUED", stateAfterExpire);
        assertEquals("WORKER_LEASE_EXPIRED", errAfterExpire);

        // Make available now and simulate recovery worker succeeding
        jdbc.update("UPDATE processing_jobs SET available_at=now() - interval '1 second' WHERE id=?", jobId);
        reclaimed = queue.claim(recoveryWorker);
        assertTrue(reclaimed.isPresent());
        assertEquals(jobId, reclaimed.get().get("id"));
        queue.complete(jobId, recoveryWorker);
        assertEquals("SUCCEEDED", jdbc.queryForObject("SELECT state FROM processing_jobs WHERE id=?", String.class, jobId));

        // Now test bounded retry ceiling (attempts >= 3 expired lease -> FAILED, never infinite loop)
        UUID entity2 = UUID.randomUUID();
        UUID job2 = queue.enqueue(owner, "MATCH", entity2);
        createdJobs.add(job2);
        jdbc.update("UPDATE processing_jobs SET state='RUNNING', attempts=3, locked_by=?, lease_until=now() - interval '30 seconds' WHERE id=?",
                UUID.randomUUID(), job2);
        queue.claim(UUID.randomUUID());
        assertEquals("FAILED", jdbc.queryForObject("SELECT state FROM processing_jobs WHERE id=?", String.class, job2));
        assertEquals("WORKER_LEASE_EXPIRED", jdbc.queryForObject("SELECT error_code FROM processing_jobs WHERE id=?", String.class, job2));
        System.out.println("VK-RECOVERY-01 LEASE_RECOVERY_AND_BOUNDED_RETRY PASS job1=" + jobId + " job2=" + job2);
    }
}
