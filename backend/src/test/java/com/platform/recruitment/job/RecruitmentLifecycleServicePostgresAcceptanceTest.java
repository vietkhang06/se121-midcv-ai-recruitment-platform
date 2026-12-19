package com.platform.recruitment.job;

import com.platform.recruitment.application.*;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.company.*;
import com.platform.recruitment.cv.*;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import com.platform.recruitment.user.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import javax.sql.DataSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/** Real proxied Spring services against a one-off PostgreSQL database. Opt-in only. */
@EnabledIfEnvironmentVariable(named = "MIDCV_RUN_LIFECYCLE_SERVICE_TESTS", matches = "true")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE, properties = {
        "app.worker-enabled=false", "spring.task.scheduling.enabled=false", "app.email-mode=MOCK",
        "spring.jpa.open-in-view=false", "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true", "spring.flyway.validate-on-migrate=true",
        "spring.main.banner-mode=off", "app.admin.bootstrap.email="
})
class RecruitmentLifecycleServicePostgresAcceptanceTest {
    private static final List<UUID> fixtureJobs = new ArrayList<>();
    private static Path storage;

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) throws Exception {
        String url = required("MIDCV_DISPOSABLE_DB_URL");
        String user = required("MIDCV_DISPOSABLE_DB_USER");
        String password = required("MIDCV_DISPOSABLE_DB_PASSWORD");
        String dbName = databaseName(url);
        assertTrue(dbName.matches("midcv_lifecycle_test_[0-9]{8}_[a-f0-9]+"),
                "Lifecycle service tests require a uniquely named isolated database");
        assertFalse(user.equalsIgnoreCase("postgres"), "Tests must use the restricted test role");

        try (var connection = DriverManager.getConnection(url, user, password);
             var statement = connection.createStatement();
             var rows = statement.executeQuery("SELECT current_database(), current_user, "
                     + "(SELECT rolsuper FROM pg_roles WHERE rolname=current_user), "
                     + "has_database_privilege(current_user, 'postgres', 'CONNECT')")) {
            assertTrue(rows.next());
            assertEquals(dbName, rows.getString(1));
            assertEquals(user, rows.getString(2));
            assertFalse(rows.getBoolean(3), "Test role must not be a superuser");
            assertFalse(rows.getBoolean(4), "Test role must not connect to the cluster postgres database");
        }
        try (var connection = DriverManager.getConnection(url, user, password);
             var statement = connection.createStatement();
             var rows = statement.executeQuery("SELECT count(*) FROM pg_database WHERE datname IN "
                     + "('airecruit_db','midcv_h5_production_v1','se214','se100')")) {
            assertTrue(rows.next());
            assertEquals(0, rows.getInt(1), "Owner databases must not exist in the test cluster");
        }
        storage = Files.createTempDirectory("midcv-lifecycle-service-test-");
        properties.add("spring.datasource.url", () -> url);
        properties.add("spring.datasource.username", () -> user);
        properties.add("spring.datasource.password", () -> password);
        properties.add("app.upload-dir", () -> storage.toString());
        properties.add("app.file-storage-path", () -> storage.toString());
    }

    @Autowired ApplicationService applicationService;
    @Autowired JobService jobService;
    @Autowired UserRepository users;
    @Autowired CandidateProfileRepository candidates;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiters;
    @Autowired JobRepository jobs;
    @Autowired CVRepository cvs;
    @Autowired CVVersionRepository cvVersions;
    @Autowired ApplicationRepository applications;
    @Autowired ApplicationCVSnapshotRepository snapshots;
    @Autowired JdbcTemplate db;

    private final List<UUID> fixtureUsers = new ArrayList<>();
    private final List<UUID> fixtureCompanies = new ArrayList<>();
    private UUID candidateId;
    private UUID cvId;

    @BeforeEach
    void clearFixtureTracking() {
        fixtureJobs.clear();
        fixtureUsers.clear();
        fixtureCompanies.clear();
    }

    @AfterEach
    void removeOnlyAcceptanceFixtures() {
        for (UUID jobId : fixtureJobs) {
            db.update("DELETE FROM applications WHERE job_id=?", jobId);
            db.update("DELETE FROM processing_jobs WHERE entity_id=?", jobId);
            db.update("DELETE FROM document_versions WHERE document_id=?", jobId);
            db.update("DELETE FROM documents WHERE id=?", jobId);
            db.update("DELETE FROM jobs WHERE id=?", jobId);
        }
        if (cvId != null) {
            db.update("DELETE FROM processing_jobs WHERE entity_id IN (SELECT id FROM cv_versions WHERE cv_id=?)", cvId);
            db.update("DELETE FROM document_versions WHERE document_id=?", cvId);
            db.update("DELETE FROM documents WHERE id=?", cvId);
            db.update("DELETE FROM cv_versions WHERE cv_id=?", cvId);
            db.update("DELETE FROM cvs WHERE id=?", cvId);
        }
        if (candidateId != null) db.update("DELETE FROM candidate_profiles WHERE id=?", candidateId);
        for (UUID userId : fixtureUsers) db.update("DELETE FROM recruiter_profiles WHERE user_id=?", userId);
        for (UUID userId : fixtureUsers) db.update("DELETE FROM users WHERE id=?", userId);
        for (UUID companyId : fixtureCompanies) db.update("DELETE FROM companies WHERE id=?", companyId);
        if (storage != null) {
            try (var paths = Files.walk(storage)) {
                paths.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
                    try { Files.deleteIfExists(path); } catch (Exception ignored) { }
                });
            } catch (Exception ignored) { }
        }
    }

    @Test
    void concurrentDuplicateSubmissionsThroughApplicationServiceCreateOneApplicationAndSnapshot() throws Exception {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<Boolean> first = pool.submit(() -> submitAfter(start, fixture));
            Future<Boolean> second = pool.submit(() -> submitAfter(start, fixture));
            start.countDown();
            int accepted = (first.get(20, TimeUnit.SECONDS) ? 1 : 0)
                    + (second.get(20, TimeUnit.SECONDS) ? 1 : 0);
            assertEquals(1, accepted);
        }
        assertEquals(1, applications.findByJobId(fixture.job().getId()).size());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM application_cv_snapshots s JOIN applications a "
                + "ON a.id=s.application_id WHERE a.job_id=?", Integer.class, fixture.job().getId()));
    }

    @Test
    void applyRacingCloseLeavesEitherOneCommittedHistoricalApplicationOrNone() throws Exception {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        CountDownLatch start = new CountDownLatch(1);
        AtomicReference<Throwable> applyFailure = new AtomicReference<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<?> apply = pool.submit(() -> {
                await(start);
                try { submit(fixture); } catch (Throwable error) { applyFailure.set(error); }
            });
            Future<?> close = pool.submit(() -> { await(start); jobService.closeJob(fixture.hr(), fixture.job().getId()); });
            start.countDown();
            apply.get(20, TimeUnit.SECONDS);
            close.get(20, TimeUnit.SECONDS);
        }
        assertEquals(JobStatus.CLOSED, jobs.findById(fixture.job().getId()).orElseThrow().getStatus());
        List<Application> persisted = applications.findByJobId(fixture.job().getId());
        assertTrue(persisted.size() <= 1);
        if (persisted.isEmpty()) assertNotNull(applyFailure.get());
        else {
            assertNull(applyFailure.get());
            Application app = persisted.getFirst();
            assertTrue(snapshots.findByApplicationId(app.getId()).isPresent());
            assertEquals(ApplicationStatus.SUBMITTED, app.getStatus());
        }
    }

    @Test
    void applyRacingDeleteCannotOrphanAnApplicationAndPublishedJobCannotBeDeleted() throws Exception {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        CountDownLatch start = new CountDownLatch(1);
        AtomicReference<Throwable> deleteFailure = new AtomicReference<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<?> apply = pool.submit(() -> { await(start); submit(fixture); });
            Future<?> delete = pool.submit(() -> {
                await(start);
                try { jobService.deleteDraftJob(fixture.hr(), fixture.job().getId()); }
                catch (Throwable error) { deleteFailure.set(error); }
            });
            start.countDown();
            apply.get(20, TimeUnit.SECONDS);
            delete.get(20, TimeUnit.SECONDS);
        }
        assertNotNull(deleteFailure.get());
        assertTrue(jobs.findById(fixture.job().getId()).isPresent());
        Application saved = applications.findByJobId(fixture.job().getId()).getFirst();
        assertTrue(snapshots.findByApplicationId(saved.getId()).isPresent());
    }

    @Test
    void failureAfterApplicationInsertRollsBackApplicationAndSnapshot() {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        String suffix = UUID.randomUUID().toString().replace("-", "");
        String function = "lc_fail_snapshot_" + suffix;
        String trigger = "lc_fail_snapshot_trigger_" + suffix;
        db.execute("CREATE FUNCTION " + function + "() RETURNS trigger LANGUAGE plpgsql AS $$ "
                + "BEGIN RAISE EXCEPTION 'controlled lifecycle rollback'; END $$");
        db.execute("CREATE TRIGGER " + trigger + " BEFORE INSERT ON application_cv_snapshots "
                + "FOR EACH ROW EXECUTE FUNCTION " + function + "()");
        try {
            assertThrows(RuntimeException.class, () -> submit(fixture));
        } finally {
            db.execute("DROP TRIGGER IF EXISTS " + trigger + " ON application_cv_snapshots");
            db.execute("DROP FUNCTION IF EXISTS " + function + "()");
        }
        assertEquals(0, applications.findByJobId(fixture.job().getId()).size());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM application_cv_snapshots s JOIN applications a "
                + "ON a.id=s.application_id WHERE a.job_id=?", Integer.class, fixture.job().getId()));
    }

    @Test
    void closingJobPreservesExistingApplicationCvSnapshot() {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        ApplicationResponse response = submit(fixture);
        String rawBefore = snapshots.findByApplicationId(response.getId()).orElseThrow().getRawTextSnapshot();
        jobService.closeJob(fixture.hr(), fixture.job().getId());
        Application persisted = applications.findById(response.getId()).orElseThrow();
        assertEquals(ApplicationStatus.SUBMITTED, persisted.getStatus());
        assertEquals(rawBefore, snapshots.findByApplicationId(response.getId()).orElseThrow().getRawTextSnapshot());
    }

    @Test
    void closeCommittedBeforeApplyRejectsWithoutCreatingApplicationOrSnapshot() {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        jobService.closeJob(fixture.hr(), fixture.job().getId());

        assertThrows(RuntimeException.class, () -> submit(fixture));
        assertEquals(0, applications.findByJobId(fixture.job().getId()).size());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM application_cv_snapshots s JOIN applications a "
                + "ON a.id=s.application_id WHERE a.job_id=?", Integer.class, fixture.job().getId()));
    }

    @Test
    void draftDeletionCommittedBeforeApplyLeavesNoOrphanApplication() {
        Fixture fixture = fixture(JobStatus.DRAFT);
        jobService.deleteDraftJob(fixture.hr(), fixture.job().getId());

        assertThrows(RuntimeException.class, () -> submit(fixture));
        assertTrue(jobs.findById(fixture.job().getId()).isEmpty());
        assertEquals(0, applications.findByJobId(fixture.job().getId()).size());
    }

    @Test
    void renewalUsesTheLastAvailableSlotAndRejectsWhenQuotaIsFullWithoutChangingDeadline() {
        Fixture fixture = fixture(JobStatus.PUBLISHED);
        LocalDate expiredDeadline = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).minusDays(1);
        fixture.job().setApplicationDeadline(expiredDeadline);
        jobs.saveAndFlush(fixture.job());
        for (int i = 0; i < 4; i++) addJob(fixture.company(), JobStatus.PUBLISHED,
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(5));

        CreateJobRequest renewal = updateRequest(fixture.job(), LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(30));
        jobService.updateJob(fixture.hr(), fixture.job().getId(), renewal);
        assertEquals(renewal.getApplicationDeadline(), jobs.findById(fixture.job().getId()).orElseThrow().getApplicationDeadline());

        addJob(fixture.company(), JobStatus.PUBLISHED,
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(5));
        LocalDate beforeRejectedRenewal = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).minusDays(2);
        fixture.job().setApplicationDeadline(beforeRejectedRenewal);
        jobs.saveAndFlush(fixture.job());
        LocalDate requested = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(45);
        assertThrows(RuntimeException.class, () -> jobService.updateJob(fixture.hr(), fixture.job().getId(),
                updateRequest(fixture.job(), requested)));
        assertEquals(beforeRejectedRenewal, db.queryForObject("SELECT application_deadline FROM jobs WHERE id=?",
                LocalDate.class, fixture.job().getId()));
    }

    @Test
    void simultaneousReopeningsSerializeCompanyQuotaAndCannotExceedFiveActiveJobs() throws Exception {
        Fixture fixture = fixture(JobStatus.CLOSED);
        for (int i = 0; i < 4; i++) addJob(fixture.company(), JobStatus.PUBLISHED,
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(5));
        Job other = addJob(fixture.company(), JobStatus.CLOSED,
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(10));
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<Boolean> first = pool.submit(() -> reopenAfter(start, fixture.hr(), fixture.job().getId()));
            Future<Boolean> second = pool.submit(() -> reopenAfter(start, fixture.hr(), other.getId()));
            start.countDown();
            assertEquals(1, (first.get(20, TimeUnit.SECONDS) ? 1 : 0)
                    + (second.get(20, TimeUnit.SECONDS) ? 1 : 0));
        }
        long active = jobs.countRecruitingByDeadline(JobStatus.PUBLISHED, CompanyOperationalStatus.ACTIVE,
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")));
        assertEquals(5, active);
    }

    private boolean submitAfter(CountDownLatch start, Fixture fixture) {
        await(start);
        try { submit(fixture); return true; }
        catch (RuntimeException expectedForDuplicateLoser) { return false; }
    }

    private ApplicationResponse submit(Fixture fixture) {
        SubmitApplicationRequest request = new SubmitApplicationRequest();
        request.setJobId(fixture.job().getId());
        request.setCvId(fixture.cv().getId());
        return applicationService.submitApplication(fixture.candidate(), request);
    }

    private Fixture fixture(JobStatus status) {
        User candidateUser = saveUser(Role.CANDIDATE, "candidate");
        CandidateProfile candidate = candidates.saveAndFlush(CandidateProfile.builder()
                .user(candidateUser).fullName("Disposable lifecycle candidate").build());
        candidateId = candidate.getId();

        User hr = saveUser(Role.HR, "hr");
        Company company = companies.saveAndFlush(Company.builder().name("Lifecycle " + UUID.randomUUID())
                .verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build());
        fixtureCompanies.add(company.getId());
        recruiters.saveAndFlush(RecruiterProfile.builder().user(hr).company(company)
                .fullName("Disposable recruiter").build());

        Job job = jobs.saveAndFlush(Job.builder().company(company).title("Lifecycle fixture " + UUID.randomUUID())
                .industry("TECHNOLOGY").seniority("JUNIOR").description("Synthetic Java backend role")
                .applicationDeadline(LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(2))
                .vacancyCount(2).status(status).build());
        fixtureJobs.add(job.getId());

        CV cv = cvs.saveAndFlush(CV.builder().candidate(candidate).title("Confirmed fixture CV")
                .creationPath(CVCreationPath.BUILDER).status("CONFIRMED").build());
        cvId = cv.getId();
        cvVersions.saveAndFlush(CVVersion.builder().cv(cv).versionNumber(1).title("Confirmed v1")
                .status("CONFIRMED").rawTextContent("Java backend experience")
                .structuredJsonContent("{\"summary\":\"Java backend developer\",\"skills\":[\"Java\"]}")
                .build());
        return new Fixture(candidateUser, candidate, hr, job, cv, company);
    }

    private Job addJob(Company company, JobStatus status, LocalDate deadline) {
        Job job = jobs.saveAndFlush(Job.builder().company(company).title("Quota fixture " + UUID.randomUUID())
                .industry("TECHNOLOGY").seniority("JUNIOR").description("Synthetic quota role")
                .applicationDeadline(deadline).vacancyCount(1).status(status).build());
        fixtureJobs.add(job.getId());
        return job;
    }

    private static CreateJobRequest updateRequest(Job job, LocalDate deadline) {
        CreateJobRequest request = new CreateJobRequest();
        request.setTitle(job.getTitle()); request.setIndustry(job.getIndustry());
        request.setSeniority(job.getSeniority()); request.setDescription(job.getDescription());
        request.setApplicationDeadline(deadline); request.setVacancyCount(java.math.BigDecimal.ONE);
        return request;
    }

    private boolean reopenAfter(CountDownLatch start, User hr, UUID jobId) {
        await(start);
        try { jobService.publishJob(hr, jobId); return true; }
        catch (RuntimeException quotaOrTransitionRejection) { return false; }
    }

    private User saveUser(Role role, String prefix) {
        User user = users.saveAndFlush(User.builder().email(prefix + "-" + UUID.randomUUID() + "@example.test")
                .passwordHash("test-only-not-authenticatable").role(role).emailVerified(true).build());
        fixtureUsers.add(user.getId());
        return user;
    }

    private static void await(CountDownLatch latch) {
        try {
            assertTrue(latch.await(10, TimeUnit.SECONDS), "Concurrency start gate timed out");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(error);
        }
    }

    private static String databaseName(String url) {
        if (!url.startsWith("jdbc:postgresql://127.0.0.1:"))
            throw new IllegalStateException("Disposable PostgreSQL must be bound to local loopback");
        String path = url.substring(url.lastIndexOf('/') + 1);
        int query = path.indexOf('?');
        return (query >= 0 ? path.substring(0, query) : path).toLowerCase(Locale.ROOT);
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing " + name);
        return value.trim();
    }

    private record Fixture(User candidate, CandidateProfile candidateProfile, User hr, Job job, CV cv,
                           Company company) { }
}
