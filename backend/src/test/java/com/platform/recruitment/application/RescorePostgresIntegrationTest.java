package com.platform.recruitment.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.common.UnauthorizedAccessException;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.event.Events;
import com.platform.recruitment.ai.AiClient;
import com.platform.recruitment.embedding.VersionedEmbeddingLifecycle;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import com.platform.recruitment.github.ApplicationGithubEvidenceService;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.matching.JobMatchingPolicyRepository;
import com.platform.recruitment.matching.JobMatchingPolicyService;
import com.platform.recruitment.matching.MatchResultRepository;
import com.platform.recruitment.matching.MatchingEngineService;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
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
import static org.mockito.Mockito.*;

/**
 * Environment-driven disposable PostgreSQL integration suite for VK-APPLY-02.
 * Fails closed unless MIDCV_RUN_DISPOSABLE_DB_TESTS=true and the target database
 * is explicitly identified as a disposable/test database.
 */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_DISPOSABLE_DB_TESTS", matches = "true")
class RescorePostgresIntegrationTest {

    private static final Set<String> FORBIDDEN_DB_NAMES = Set.of(
            "airecruit_db", "postgres", "prod", "production", "demo", "staging", "midcv", "midcv_prod"
    );

    private static JdbcTemplate jdbc;
    private static DataSourceTransactionManager txManager;

    private ApplicationAiDispatch dispatch;
    private JobQueue jobQueue;
    private VersionedEmbeddingLifecycle vectors;
    private AiClient ai;

    private final List<UUID> createdProcessingJobs = new ArrayList<>();
    private final List<UUID> createdApplications = new ArrayList<>();
    private final List<UUID> createdDocVersions = new ArrayList<>();
    private final List<UUID> createdDocs = new ArrayList<>();
    private final List<UUID> createdJobs = new ArrayList<>();
    private final List<UUID> createdCandidates = new ArrayList<>();
    private final List<UUID> createdCompanies = new ArrayList<>();
    private final List<UUID> createdUsers = new ArrayList<>();

    @BeforeAll
    static void initDisposableDb() {
        String url = requireEnv("MIDCV_DISPOSABLE_DB_URL");
        String user = requireEnv("MIDCV_DISPOSABLE_DB_USER");
        String password = requireEnv("MIDCV_DISPOSABLE_DB_PASSWORD");

        assertSafeDisposableDbName(extractDbName(url), "JDBC URL");

        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(url);
        ds.setUsername(user);
        ds.setPassword(password);

        jdbc = new JdbcTemplate(ds);
        String actualDbName = jdbc.queryForObject("SELECT current_database()", String.class);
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
        Events events = new Events(jdbc, new ObjectMapper());
        jobQueue = new JobQueue(jdbc, events, txManager);
        ai = mock(AiClient.class);
        when(ai.activeEmbeddingModel()).thenReturn("bge-m3:latest");
        vectors = new VersionedEmbeddingLifecycle(jdbc, new ObjectMapper(), jobQueue, ai);
        dispatch = new ApplicationAiDispatch(jdbc, jobQueue, vectors);
    }

    @Test
    void concurrentEmbeddingRequestsReuseActiveJobAndReadyVector() throws Exception {
        UUID owner = createUser("CANDIDATE");
        UUID candidate = createCandidate(owner, "Embedding idempotence");
        UUID version = createCvAndVersion(owner, candidate, "Java PostgreSQL REST API");
        try (var pool = Executors.newFixedThreadPool(6)) {
            var requests = new ArrayList<java.util.concurrent.Future<?>>();
            for (int i = 0; i < 12; i++) {
                requests.add(pool.submit(() -> new TransactionTemplate(txManager)
                        .executeWithoutResult(tx -> vectors.enqueueIfNeeded(owner, version))));
            }
            for (var request : requests) request.get(15, TimeUnit.SECONDS);
        }
        String count = "SELECT count(*) FROM processing_jobs WHERE kind='EMBED' AND entity_id=?";
        assertEquals(1L, jdbc.queryForObject(count, Long.class, version));
        jdbc.update("UPDATE processing_jobs SET state='SUCCEEDED' WHERE kind='EMBED' AND entity_id=?", version);
        jdbc.update("UPDATE document_versions SET state='READY', embedding=array_fill(1::real,ARRAY[1024])::vector,"
                + "embedding_model='bge-m3:latest',embedding_dimension=1024,embedding_source_sha=? WHERE id=?", com.platform.recruitment.document.Documents.shaHex("Java PostgreSQL REST API"), version);

        vectors.enqueueIfNeeded(owner, version);
        assertEquals(1L, jdbc.queryForObject(count, Long.class, version));

        when(ai.activeEmbeddingModel()).thenReturn("bge-m3:next");
        vectors.enqueueIfNeeded(owner, version);
        vectors.enqueueIfNeeded(owner, version);
        assertEquals(2L, jdbc.queryForObject(count, Long.class, version));
        assertEquals(1L, jdbc.queryForObject(count + " AND state='QUEUED'", Long.class, version));
        assertEquals("bge-m3:latest", jdbc.queryForObject(
                "SELECT embedding_model FROM document_versions WHERE id=?", String.class, version));

        UUID revised = createCvAndVersion(owner, candidate, "Changed source text");
        vectors.enqueueIfNeeded(owner, revised);
        assertEquals(1L, jdbc.queryForObject(count + " AND state='QUEUED'", Long.class, revised));
    }

    @AfterEach
    void cleanUp() {
        if (jdbc == null) return;
        for (UUID appId : createdApplications) {
            jdbc.update("DELETE FROM job_events WHERE job_id IN (SELECT id FROM processing_jobs WHERE entity_id = ?)", appId);
            jdbc.update("DELETE FROM processing_jobs WHERE entity_id = ?", appId);
        }
        for (UUID dvId : createdDocVersions) {
            jdbc.update("DELETE FROM job_events WHERE job_id IN (SELECT id FROM processing_jobs WHERE entity_id = ?)", dvId);
            jdbc.update("DELETE FROM processing_jobs WHERE entity_id = ?", dvId);
        }
        for (UUID pjId : createdProcessingJobs) {
            jdbc.update("DELETE FROM job_events WHERE job_id = ?", pjId);
            jdbc.update("DELETE FROM processing_jobs WHERE id = ?", pjId);
        }
        for (UUID id : createdApplications) jdbc.update("DELETE FROM applications WHERE id = ?", id);
        for (UUID id : createdDocVersions) jdbc.update("DELETE FROM cv_versions WHERE id = ?", id);
        for (UUID id : createdDocs) jdbc.update("DELETE FROM cvs WHERE id = ?", id);
        for (UUID id : createdDocVersions) jdbc.update("DELETE FROM document_versions WHERE id = ?", id);
        for (UUID id : createdDocs) jdbc.update("DELETE FROM documents WHERE id = ?", id);
        for (UUID id : createdJobs) jdbc.update("DELETE FROM jobs WHERE id = ?", id);
        for (UUID id : createdCandidates) jdbc.update("DELETE FROM candidate_profiles WHERE id = ?", id);
        for (UUID id : createdCompanies) jdbc.update("DELETE FROM companies WHERE id = ?", id);
        for (UUID id : createdUsers) jdbc.update("DELETE FROM users WHERE id = ?", id);

        createdProcessingJobs.clear();
        createdApplications.clear();
        createdDocVersions.clear();
        createdDocs.clear();
        createdJobs.clear();
        createdCandidates.clear();
        createdCompanies.clear();
        createdUsers.clear();
    }

    private UUID createUser(String role) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users(id, email, password_hash, role, account_plan, account_status, email_verified, is_active) VALUES (?,?,?,?, 'STANDARD', 'ACTIVE', true, true)",
                id, "vk-rescore-" + id + "@example.test", "hash", role);
        createdUsers.add(id);
        return id;
    }

    private UUID createCompany(String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO companies(id, name, verification_status, operational_status) VALUES (?, ?, 'VERIFIED', 'ACTIVE')",
                id, name + "-" + id);
        createdCompanies.add(id);
        return id;
    }

    private UUID createCandidate(UUID userId, String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO candidate_profiles(id, user_id, full_name) VALUES (?, ?, ?)", id, userId, name);
        createdCandidates.add(id);
        return id;
    }

    private UUID createJobWithJdVersion(UUID companyId, UUID hrUserId, String jdEmbeddingText) {
        UUID jobId = UUID.randomUUID();
        jdbc.update("INSERT INTO jobs(id, company_id, title, industry, seniority, description, status) VALUES (?, ?, 'Java Backend', 'IND_TECH', 'JUNIOR', 'Spring Boot SQL', 'PUBLISHED')",
                jobId, companyId);
        createdJobs.add(jobId);

        jdbc.update("INSERT INTO documents(id, owner_id, kind, title) VALUES (?, ?, 'JD', 'Java Backend JD')", jobId, hrUserId);
        createdDocs.add(jobId);

        UUID jdVerId = UUID.randomUUID();
        jdbc.update("INSERT INTO document_versions(id, document_id, version_no, source_sha, embedding_text, state) VALUES (?, ?, 1, ?, ?, 'READY')",
                jdVerId, jobId, "sha-jd-" + jdVerId, jdEmbeddingText);
        createdDocVersions.add(jdVerId);
        return jdVerId;
    }

    private UUID createCvAndVersion(UUID ownerId, UUID candidateId, String cvEmbeddingText) {
        UUID cvDocId = UUID.randomUUID();
        jdbc.update("INSERT INTO cvs(id, candidate_id, title, creation_path, status) VALUES (?, ?, 'Candidate CV', 'UPLOAD', 'CONFIRMED')", cvDocId, candidateId);
        jdbc.update("INSERT INTO documents(id, owner_id, kind, title) VALUES (?, ?, 'CV', 'Candidate CV')", cvDocId, ownerId);
        createdDocs.add(cvDocId);

        UUID cvVerId = UUID.randomUUID();
        jdbc.update("INSERT INTO cv_versions(id, cv_id, version_number, title, status, raw_text_content) VALUES (?, ?, 1, 'Candidate CV', 'CONFIRMED', ?)",
                cvVerId, cvDocId, cvEmbeddingText);
        jdbc.update("INSERT INTO document_versions(id, document_id, version_no, source_sha, embedding_text, state) VALUES (?, ?, 1, ?, ?, 'READY')",
                cvVerId, cvDocId, "sha-cv-" + cvVerId, cvEmbeddingText);
        createdDocVersions.add(cvVerId);
        return cvVerId;
    }

    private UUID insertApplication(UUID jobId, UUID candidateId, UUID cvDocId, UUID cvVerId, UUID jdVerId,
                                   Boolean consent, String consentVersion, Boolean eligible, String status, boolean dispatchPending) {
        UUID appId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO applications(id, job_id, candidate_id, applied_cv_id, applied_cv_version_id, applied_jd_version_id,
                                         ai_analysis_consent, ai_consent_version, ai_scoring_eligible_snapshot, status, ai_dispatch_pending)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, appId, jobId, candidateId, cvDocId, cvVerId, jdVerId,
                consent != null && consent, consentVersion, eligible, status, dispatchPending);
        createdApplications.add(appId);
        return appId;
    }

    @Test
    @DisplayName("VK-APPLY-02 [1-4]: Legacy consent omitted/false/true all rescore and dispatch once")
    void rescoreAcceptsOmittedFalseAndTrueLegacyConsentAndDispatchesOnce() {
        UUID hrOwnerUserId = createUser("HR");
        UUID companyA = createCompany("Company-Consent");
        UUID jdVerId = createJobWithJdVersion(companyA, hrOwnerUserId, "Java Spring Boot PostgreSQL backend");
        UUID jobId = createdJobs.getLast();

        UUID u1 = createUser("CANDIDATE");
        UUID c1 = createCandidate(u1, "Legacy Omitted");
        UUID cvVer1 = createCvAndVersion(u1, c1, "Java Spring Boot CV 1");
        UUID cvDoc1 = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVer1);
        UUID appLegacyOmitted = insertApplication(jobId, c1, cvDoc1, cvVer1, jdVerId, false, null, true, "SUBMITTED", false);

        UUID u2 = createUser("CANDIDATE");
        UUID c2 = createCandidate(u2, "Legacy False");
        UUID cvVer2 = createCvAndVersion(u2, c2, "Java Spring Boot CV 2");
        UUID cvDoc2 = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVer2);
        UUID appLegacyFalse = insertApplication(jobId, c2, cvDoc2, cvVer2, jdVerId, false, "employer-ai-v1", true, "SUBMITTED", false);

        UUID u3 = createUser("CANDIDATE");
        UUID c3 = createCandidate(u3, "Consent True");
        UUID cvVer3 = createCvAndVersion(u3, c3, "Java Spring Boot CV 3");
        UUID cvDoc3 = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVer3);
        UUID appConsentTrue = insertApplication(jobId, c3, cvDoc3, cvVer3, jdVerId, true, "quick-apply-v1", true, "SUBMITTED", false);

        assertEquals(3, dispatch.requestRescore(jobId, null));
        assertTrue(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appLegacyOmitted));
        assertTrue(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appLegacyFalse));
        assertTrue(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appConsentTrue));

        for (int i = 0; i < 4; i++) {
            dispatch.dispatchOne();
        }
        Integer matchJobs = jdbc.queryForObject(
                "SELECT count(*) FROM processing_jobs WHERE kind='MATCH' AND entity_id IN (?,?,?) AND state='QUEUED'",
                Integer.class, appLegacyOmitted, appLegacyFalse, appConsentTrue);
        assertEquals(3, matchJobs);
    }

    @Test
    @DisplayName("VK-APPLY-02 [5-6,11]: Repeated rescore is idempotent while pending or in-flight")
    void rescoreIsIdempotentWhenPendingOrMatchJobInFlight() {
        UUID hrOwnerUserId = createUser("HR");
        UUID companyA = createCompany("Company-Idempotent");
        UUID jdVerId = createJobWithJdVersion(companyA, hrOwnerUserId, "Java Spring Boot PostgreSQL backend");
        UUID jobId = createdJobs.getLast();

        UUID u = createUser("CANDIDATE");
        UUID c = createCandidate(u, "Idempotent Cand");
        UUID cvVer = createCvAndVersion(u, c, "Java Spring Boot CV");
        UUID cvDoc = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVer);
        UUID appId = insertApplication(jobId, c, cvDoc, cvVer, jdVerId, false, "employer-ai-v1", true, "SUBMITTED", false);

        assertEquals(1, dispatch.requestRescore(jobId, appId));
        assertEquals(0, dispatch.requestRescore(jobId, null), "Repeated job rescore while pending must return 0");
        assertEquals(0, dispatch.requestRescore(jobId, appId), "Repeated app rescore while pending must return 0");

        dispatch.dispatchOne();
        assertFalse(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appId));
        assertEquals(1, jdbc.queryForObject(
                "SELECT count(*) FROM processing_jobs WHERE kind='MATCH' AND entity_id=? AND state='QUEUED'",
                Integer.class, appId));

        assertEquals(0, dispatch.requestRescore(jobId, appId), "Rescore while MATCH is QUEUED must return 0");
    }

    @Test
    @DisplayName("VK-APPLY-02 [9-10]: Ineligible and empty-snapshot applications are excluded")
    void rescoreExcludesIneligibleAndMissingSnapshotApplications() {
        UUID hrOwnerUserId = createUser("HR");
        UUID companyA = createCompany("Company-Exclude");
        UUID jdVerId = createJobWithJdVersion(companyA, hrOwnerUserId, "Java Spring Boot PostgreSQL backend");
        UUID jobId = createdJobs.getLast();

        UUID uIneligible = createUser("CANDIDATE");
        UUID cIneligible = createCandidate(uIneligible, "Not Eligible");
        UUID cvVerIneligible = createCvAndVersion(uIneligible, cIneligible, "Java Spring Boot CV");
        UUID cvDocIneligible = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVerIneligible);
        UUID appIneligible = insertApplication(jobId, cIneligible, cvDocIneligible, cvVerIneligible, jdVerId, true, "quick-apply-v1", false, "SUBMITTED", false);

        UUID uBadSnap = createUser("CANDIDATE");
        UUID cBadSnap = createCandidate(uBadSnap, "Empty Snapshot");
        UUID cvVerBadSnap = createCvAndVersion(uBadSnap, cBadSnap, "   ");
        UUID cvDocBadSnap = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVerBadSnap);
        UUID appBadSnap = insertApplication(jobId, cBadSnap, cvDocBadSnap, cvVerBadSnap, jdVerId, true, "quick-apply-v1", true, "SUBMITTED", false);

        assertEquals(0, dispatch.requestRescore(jobId, null));
        assertFalse(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appIneligible));
        assertFalse(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appBadSnap));
    }

    @Test
    @DisplayName("VK-APPLY-02 [8]: Cross-tenant HR rescore is denied with UnauthorizedAccessException")
    void rescoreRejectsCrossTenantRecruiterWithUnauthorizedAccessException() {
        UUID hrOwnerUserId = createUser("HR");
        UUID otherHrUserId = createUser("HR");
        UUID companyA = createCompany("Company-Owner");
        UUID companyB = createCompany("Company-Intruder");
        UUID jdVerId = createJobWithJdVersion(companyA, hrOwnerUserId, "Java Spring Boot PostgreSQL backend");
        UUID jobId = createdJobs.getLast();

        UUID u = createUser("CANDIDATE");
        UUID c = createCandidate(u, "Target Cand");
        UUID cvVer = createCvAndVersion(u, c, "Java Spring Boot CV");
        UUID cvDoc = jdbc.queryForObject("SELECT document_id FROM document_versions WHERE id=?", UUID.class, cvVer);
        UUID appId = insertApplication(jobId, c, cvDoc, cvVer, jdVerId, true, "employer-ai-v1", true, "SUBMITTED", false);

        JobRepository jobRepo = mock(JobRepository.class);
        RecruiterProfileRepository rpRepo = mock(RecruiterProfileRepository.class);
        ApplicationRepository appRepo = mock(ApplicationRepository.class);
        JobMatchingPolicyService policyService = new JobMatchingPolicyService(
                mock(JobMatchingPolicyRepository.class), jobRepo, rpRepo, appRepo,
                mock(MatchingEngineService.class), null);
        org.springframework.test.util.ReflectionTestUtils.setField(policyService, "applicationAiDispatch", dispatch);
        org.springframework.test.util.ReflectionTestUtils.setField(policyService, "jobQueue", jobQueue);

        Company ownerCompanyEntity = Company.builder().name("Company-Owner").verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        ownerCompanyEntity.setId(companyA);
        Job jobEntity = Job.builder().company(ownerCompanyEntity).title("Java Backend").status(JobStatus.PUBLISHED).build();
        jobEntity.setId(jobId);

        User intruder = User.builder().email("intruder@example.test").role(Role.HR).build();
        intruder.setId(otherHrUserId);
        Company otherCompanyEntity = Company.builder().name("Company-Intruder").verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        otherCompanyEntity.setId(companyB);
        RecruiterProfile intruderRp = RecruiterProfile.builder().user(intruder).company(otherCompanyEntity).build();

        when(jobRepo.findById(jobId)).thenReturn(Optional.of(jobEntity));
        when(rpRepo.findByUserId(otherHrUserId)).thenReturn(Optional.of(intruderRp));

        assertThrows(UnauthorizedAccessException.class, () -> policyService.queueRescore(intruder, jobId, appId));
        assertFalse(jdbc.queryForObject("SELECT ai_dispatch_pending FROM applications WHERE id=?", Boolean.class, appId));
    }
}
