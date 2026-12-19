package com.platform.recruitment.job;

import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.communication.InboxService;
import com.platform.recruitment.embedding.VersionedEmbeddingLifecycle;
import com.platform.recruitment.product.RecruiterEntitlements;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.springframework.test.util.ReflectionTestUtils;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Optional;
import java.util.UUID;
import static org.mockito.Mockito.*;

import static org.junit.jupiter.api.Assertions.*;

class JobServiceEntitlementAndPromotionUnitTest {

    @Test
    void reopeningClosedJobChecksQuotaButDoesNotRepeatInitialPublicationSideEffects() {
        JobRepository jobs = mock(JobRepository.class);
        RecruiterProfileRepository recruiters = mock(RecruiterProfileRepository.class);
        JobService service = new JobService(jobs, recruiters);
        InboxService inbox = mock(InboxService.class);
        RecruiterEntitlements entitlements = mock(RecruiterEntitlements.class);
        VersionedEmbeddingLifecycle vectors = mock(VersionedEmbeddingLifecycle.class);
        PublishedJobHook demo = mock(PublishedJobHook.class);
        service.setInbox(inbox);
        service.setRecruiterEntitlements(entitlements);
        ReflectionTestUtils.setField(service, "vectorLifecycle", vectors);
        ReflectionTestUtils.setField(service, "hrDemoAi", demo);

        Company company = Company.builder().name("Acme")
                .verificationStatus(com.platform.recruitment.company.CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        company.setId(UUID.randomUUID());
        User hr = User.builder().role(Role.HR).emailVerified(true).email("hr@example.test").build();
        hr.setId(UUID.randomUUID());
        RecruiterProfile profile = RecruiterProfile.builder().user(hr).company(company).fullName("HR").build();
        Job job = Job.builder().company(company).title("Backend Engineer").industry("Technology")
                .status(JobStatus.CLOSED).applicationDeadline(LocalDate.now().plusDays(2))
                .vacancyCount(1).build();
        job.setId(UUID.randomUUID());
        when(jobs.findByIdForUpdate(job.getId())).thenReturn(Optional.of(job));
        when(recruiters.findByUserId(hr.getId())).thenReturn(Optional.of(profile));
        when(jobs.save(job)).thenReturn(job);

        service.publishJob(hr, job.getId());

        verify(entitlements).publish(hr, job);
        verify(jobs).flush();
        verifyNoInteractions(inbox, vectors, demo);
        assertEquals(JobStatus.PUBLISHED, job.getStatus());
    }

    @Test
    void initialDraftPublicationRunsTheExistingPublicationHooksOnce() {
        JobRepository jobs = mock(JobRepository.class);
        RecruiterProfileRepository recruiters = mock(RecruiterProfileRepository.class);
        JobService service = new JobService(jobs, recruiters);
        InboxService inbox = mock(InboxService.class);
        RecruiterEntitlements entitlements = mock(RecruiterEntitlements.class);
        VersionedEmbeddingLifecycle vectors = mock(VersionedEmbeddingLifecycle.class);
        PublishedJobHook demo = mock(PublishedJobHook.class);
        service.setInbox(inbox);
        service.setRecruiterEntitlements(entitlements);
        ReflectionTestUtils.setField(service, "vectorLifecycle", vectors);
        ReflectionTestUtils.setField(service, "hrDemoAi", demo);

        Company company = Company.builder().name("Acme")
                .verificationStatus(com.platform.recruitment.company.CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        company.setId(UUID.randomUUID());
        User hr = User.builder().role(Role.HR).emailVerified(true).email("hr@example.test").build();
        hr.setId(UUID.randomUUID());
        RecruiterProfile profile = RecruiterProfile.builder().user(hr).company(company).fullName("HR").build();
        Job job = Job.builder().company(company).title("Backend Engineer").industry("Technology")
                .status(JobStatus.DRAFT).applicationDeadline(LocalDate.now().plusDays(2))
                .vacancyCount(1).build();
        job.setId(UUID.randomUUID());
        when(jobs.findByIdForUpdate(job.getId())).thenReturn(Optional.of(job));
        when(recruiters.findByUserId(hr.getId())).thenReturn(Optional.of(profile));
        when(jobs.save(job)).thenReturn(job);

        service.publishJob(hr, job.getId());

        verify(entitlements).publish(hr, job);
        verify(demo).grantDemoPackageOnPublish(job, hr);
        verify(vectors).prepareJob(job);
        verify(inbox).publishedJob(job);
    }

    @Test
    void renewingAnExpiredPublishedJobRechecksEntitlementWithoutChangingJobIdentity() {
        JobRepository jobs = mock(JobRepository.class);
        RecruiterProfileRepository recruiters = mock(RecruiterProfileRepository.class);
        JobService service = new JobService(jobs, recruiters);
        RecruiterEntitlements entitlements = mock(RecruiterEntitlements.class);
        service.setRecruiterEntitlements(entitlements);
        Company company = Company.builder().name("Acme").build();
        company.setId(UUID.randomUUID());
        User hr = User.builder().role(Role.HR).emailVerified(true).email("hr@example.test").build();
        hr.setId(UUID.randomUUID());
        RecruiterProfile profile = RecruiterProfile.builder().user(hr).company(company).fullName("HR").build();
        UUID id = UUID.randomUUID();
        Job job = Job.builder().company(company).title("Backend Engineer").industry("Technology")
                .seniority("MID").description("Backend APIs").status(JobStatus.PUBLISHED)
                .applicationDeadline(LocalDate.now().minusDays(1)).build();
        job.setId(id);
        when(jobs.findByIdForUpdate(id)).thenReturn(Optional.of(job));
        when(recruiters.findByUserId(hr.getId())).thenReturn(Optional.of(profile));
        when(jobs.save(job)).thenReturn(job);
        CreateJobRequest request = new CreateJobRequest();
        request.setTitle(job.getTitle());
        request.setIndustry(job.getIndustry());
        request.setSeniority(job.getSeniority());
        request.setDescription(job.getDescription());
        request.setApplicationDeadline(LocalDate.now().plusDays(30));

        service.updateJob(hr, id, request);

        verify(entitlements).publish(hr, job);
        assertEquals(id, job.getId());
        assertEquals(JobStatus.PUBLISHED, job.getStatus());
        assertEquals(request.getApplicationDeadline(), job.getApplicationDeadline());
    }

    @Test
    void protectedDraftDeletionUsesTruthfulConflictAndDoesNotSuggestUnsupportedClosure() {
        JobRepository jobs = mock(JobRepository.class);
        RecruiterProfileRepository recruiters = mock(RecruiterProfileRepository.class);
        JobService service = new JobService(jobs, recruiters);
        Company company = Company.builder().name("Acme").build();
        company.setId(UUID.randomUUID());
        User hr = User.builder().role(Role.HR).email("hr@example.test").build();
        hr.setId(UUID.randomUUID());
        RecruiterProfile profile = RecruiterProfile.builder().user(hr).company(company).fullName("HR").build();
        Job job = Job.builder().company(company).title("Draft").status(JobStatus.DRAFT).build();
        job.setId(UUID.randomUUID());
        when(jobs.findByIdForUpdate(job.getId())).thenReturn(Optional.of(job));
        when(jobs.findById(job.getId())).thenReturn(Optional.of(job));
        when(recruiters.findByUserId(hr.getId())).thenReturn(Optional.of(profile));
        when(jobs.hasProtectedHistory(job.getId())).thenReturn(true);

        CustomException error = assertThrows(CustomException.class,
                () -> service.deleteDraftJob(hr, job.getId()));

        assertTrue(error.getMessage().contains("dữ liệu liên quan"));
        assertFalse(error.getMessage().contains("đóng tuyển dụng"));
        verify(jobs, never()).delete(job);
    }

    @Test
    void supportsAiScreeningExpiresWhenAiScreeningUntilOrPromotedUntilElapses() {
        Job activeJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("MID_ECO_PLUS")
                .promotedUntil(ZonedDateTime.now().plusDays(7))
                .aiScreeningUntil(ZonedDateTime.now().plusDays(7))
                .build();
        activeJob.setId(UUID.randomUUID());
        assertTrue(activeJob.supportsAiScreening());

        Job expiredAiJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("MID_ECO_PLUS")
                .promotedUntil(ZonedDateTime.now().plusDays(3))
                .aiScreeningUntil(ZonedDateTime.now().minusMinutes(5))
                .build();
        expiredAiJob.setId(UUID.randomUUID());
        assertFalse(expiredAiJob.supportsAiScreening());

        Job expiredPromotedFallbackJob = Job.builder()
                .status(JobStatus.PUBLISHED)
                .aiScreeningPolicyVersion(1)
                .aiScreeningPackageCode("STANDARD_EXTRA")
                .promotedUntil(ZonedDateTime.now().minusMinutes(1))
                .aiScreeningUntil(null)
                .build();
        expiredPromotedFallbackJob.setId(UUID.randomUUID());
        assertFalse(expiredPromotedFallbackJob.supportsAiScreening());
    }

    @Test
    void jobResponseExposesPromotedFlagAndPromotedUntil() {
        JobService service = new JobService(null, null);
        Company company = Company.builder().name("Acme").build();
        company.setId(UUID.randomUUID());

        Job promotedJob = Job.builder()
                .company(company)
                .title("Senior Backend")
                .industry("Technology")
                .status(JobStatus.PUBLISHED)
                .promotedUntil(ZonedDateTime.now().plusDays(5))
                .build();
        promotedJob.setId(UUID.randomUUID());
        JobResponse promotedResp = service.mapToResponse(promotedJob);
        assertTrue(promotedResp.isPromoted());
        assertNotNull(promotedResp.getPromotedUntil());

        Job expiredJob = Job.builder()
                .company(company)
                .title("Expired Boost")
                .industry("Technology")
                .status(JobStatus.PUBLISHED)
                .promotedUntil(ZonedDateTime.now().minusHours(1))
                .build();
        expiredJob.setId(UUID.randomUUID());
        assertFalse(service.mapToResponse(expiredJob).isPromoted());
    }
}
