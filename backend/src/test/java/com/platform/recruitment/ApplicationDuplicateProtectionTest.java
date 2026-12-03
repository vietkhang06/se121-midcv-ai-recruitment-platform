package com.platform.recruitment;

import com.platform.recruitment.application.*;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.common.DuplicateApplicationException;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.cv.CV;
import com.platform.recruitment.cv.CVRepository;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.matching.CandidateRankingService;
import com.platform.recruitment.matching.MatchResultRepository;
import com.platform.recruitment.matching.MatchResult;

import com.platform.recruitment.cv.CVVersion;
import com.platform.recruitment.cv.CVVersionRepository;
import com.platform.recruitment.matching.MatchingEngineService;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ApplicationDuplicateProtectionTest {

    @Mock
    private ApplicationRepository applicationRepository;

    @Mock
    private ApplicationCVSnapshotRepository snapshotRepository;

    @Mock
    private JobRepository jobRepository;

    @Mock
    private CandidateProfileRepository candidateProfileRepository;

    @Mock
    private CVRepository cvRepository;

    @Mock
    private CVVersionRepository cvVersionRepository;

    @Mock
    private MatchingEngineService matchingEngineService;

    @InjectMocks
    private ApplicationService applicationService;

    @Mock
    private RecruiterProfileRepository recruiterProfileRepository;

    @Mock
    private CandidateRankingService candidateRankingService;

    @Mock
    private MatchResultRepository matchResultRepository;

    @Mock
    private ApplicationAuditLogRepository auditLogRepository;

    private User candidateUser;
    private CandidateProfile candidate;
    private Job job1;
    private Job job2;
    private CV cv;
    private SubmitApplicationRequest request1;

    @BeforeEach
    void setUp() {
        UUID candidateUserId = UUID.randomUUID();
        UUID candidateProfileId = UUID.randomUUID();
        UUID job1Id = UUID.randomUUID();
        UUID job2Id = UUID.randomUUID();
        UUID cvId = UUID.randomUUID();

        candidateUser = User.builder().email("candidate@test.com").role(Role.CANDIDATE).build();
        candidateUser.setId(candidateUserId);

        candidate = CandidateProfile.builder().user(candidateUser).fullName("Nguyen Van A").build();
        candidate.setId(candidateProfileId);

        job1 = Job.builder().title("Backend Engineer").status(JobStatus.PUBLISHED).build();
        job1.setId(job1Id);

        job2 = Job.builder().title("Frontend Engineer").status(JobStatus.PUBLISHED).build();
        job2.setId(job2Id);

        cv = CV.builder()
                .candidate(candidate)
                .title("Java CV")
                .status("CONFIRMED")
                .build();
        cv.setId(cvId);

        request1 = new SubmitApplicationRequest();
        request1.setJobId(job1Id);
        request1.setCvId(cvId);

        CVVersion version = CVVersion.builder()
                .cv(cv)
                .versionNumber(1)
                .structuredJsonContent("{\"skills\":[\"Java\"]}").status("CONFIRMED")
                .build();
        version.setId(UUID.randomUUID());
        lenient().when(cvVersionRepository.findByCvIdOrderByVersionNumberDesc(any())).thenReturn(List.of(version));
    }

    @Test
    @DisplayName("Case A: Normal Application Submission -> Success")
    void testNormalApplication_Success() {
        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job1.getId())).thenReturn(Optional.of(job1));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
        when(applicationRepository.existsByJobIdAndCandidateId(job1.getId(), candidate.getId())).thenReturn(false);

        Application mockApp = Application.builder().job(job1).candidate(candidate).appliedCv(cv)
                .status(ApplicationStatus.SUBMITTED).build();
        mockApp.setId(UUID.randomUUID());
        when(applicationRepository.save(any(Application.class))).thenReturn(mockApp);

        ApplicationResponse response = applicationService.submitApplication(candidateUser, request1);

        assertNotNull(response);
        assertEquals(job1.getId(), response.getJobId());
        assertEquals(candidate.getId(), response.getCandidateId());
        verify(applicationRepository, times(1)).save(any(Application.class));
        verify(snapshotRepository, times(1)).save(any(ApplicationCVSnapshot.class));
        verifyNoInteractions(matchingEngineService);
    }

    @Test
    void consentedQuickApplyStoresDurableDispatchIntentWithoutCallingQueue() {
        var lifecycle = mock(com.platform.recruitment.embedding.VersionedEmbeddingLifecycle.class);
        org.springframework.test.util.ReflectionTestUtils.setField(applicationService, "vectorLifecycle", lifecycle);
        when(lifecycle.prepareJob(job1, false)).thenReturn(UUID.randomUUID());
        request1.setAiAnalysisConsent(true);
        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job1.getId())).thenReturn(Optional.of(job1));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
        when(applicationRepository.save(any(Application.class))).thenAnswer(invocation -> {
            Application saved = invocation.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });

        ApplicationResponse response = applicationService.submitApplication(candidateUser, request1);

        assertEquals(Boolean.TRUE, response.getAiAnalysisConsent());
        org.mockito.ArgumentCaptor<Application> captured = org.mockito.ArgumentCaptor.forClass(Application.class);
        verify(applicationRepository).save(captured.capture());
        assertNotNull(captured.getValue().getAiConsentAt());
        assertEquals("employer-ai-v1", captured.getValue().getAiConsentVersion());
        verify(snapshotRepository).save(any(ApplicationCVSnapshot.class));
        assertTrue(captured.getValue().getAiDispatchPending());
        assertNotNull(captured.getValue().getAiPolicySnapshot());
        verify(lifecycle, never()).enqueueApplicationMatch(any(), any());
        verify(lifecycle).prepareConfirmedCv(any(), eq(candidateUser.getId()), eq(false));
        verifyNoInteractions(matchingEngineService);
    }

    @Test
    void previewUsesOwnedConfirmedVersionWithoutCreatingAnApplication() {
        request1.setAiAnalysisConsent(false);
        when(candidateProfileRepository.findByUserId(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findById(job1.getId())).thenReturn(Optional.of(job1));
        when(cvRepository.findById(cv.getId())).thenReturn(Optional.of(cv));
        when(matchingEngineService.previewMatch(any(), any(), any())).thenReturn(MatchResult.builder().build());

        assertNotNull(applicationService.previewApplication(candidateUser, request1));
        CVVersion selectedVersion = cvVersionRepository.findByCvIdOrderByVersionNumberDesc(cv.getId()).get(0);
        verify(matchingEngineService).previewMatch(job1.getId(), candidate.getId(), selectedVersion.getId());
        verify(applicationRepository, never()).save(any());
        verify(snapshotRepository, never()).save(any());
    }

    @Test
    @DisplayName("Case B: Duplicate Application Submission -> Rejected with 409 Conflict")
    void testDuplicateApplication_Rejection409() {
        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job1.getId())).thenReturn(Optional.of(job1));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
        when(applicationRepository.existsByJobIdAndCandidateId(job1.getId(), candidate.getId())).thenReturn(true);

        DuplicateApplicationException exception = assertThrows(
                DuplicateApplicationException.class,
                () -> applicationService.submitApplication(candidateUser, request1));

        assertTrue(exception.getMessage().contains("already submitted an application"));
        verify(applicationRepository, never()).save(any(Application.class));
        verify(snapshotRepository, never()).save(any(ApplicationCVSnapshot.class));
    }

    @Test
    @DisplayName("A published job stops accepting applications after all vacancies are hired")
    void testVacancyFilled_RejectedBeforeCvMutation() {
        job1.setVacancyCount(2);
        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job1.getId())).thenReturn(Optional.of(job1));
        when(applicationRepository.countByJobIdAndStatus(job1.getId(), ApplicationStatus.HIRED)).thenReturn(2L);

        CustomException exception = assertThrows(CustomException.class,
                () -> applicationService.submitApplication(candidateUser, request1));

        assertTrue(exception.getMessage().contains("tuyển đủ"));
        verifyNoInteractions(cvRepository);
        verify(applicationRepository, never()).save(any());
        verify(snapshotRepository, never()).save(any());
    }

    @Test
    @DisplayName("Concurrent hiring cannot exceed the job vacancy count")
    void testHireWhenVacancyFilled_RejectedUnderJobLock() {
        Company company = Company.builder().name("MidCV").build();
        company.setId(UUID.randomUUID());
        job1.setCompany(company);
        job1.setVacancyCount(1);
        User recruiterUser = User.builder().email("hr@midcv.test").role(Role.HR).build();
        recruiterUser.setId(UUID.randomUUID());
        RecruiterProfile recruiter = RecruiterProfile.builder().user(recruiterUser).company(company).build();
        Application application = Application.builder().job(job1).candidate(candidate)
                .appliedCv(cv).status(ApplicationStatus.INTERVIEWING).build();
        application.setId(UUID.randomUUID());

        when(recruiterProfileRepository.findByUserId(recruiterUser.getId())).thenReturn(Optional.of(recruiter));
        when(applicationRepository.findByIdForUpdate(application.getId())).thenReturn(Optional.of(application));
        when(jobRepository.findByIdForUpdate(job1.getId())).thenReturn(Optional.of(job1));
        when(applicationRepository.countByJobIdAndStatus(job1.getId(), ApplicationStatus.HIRED)).thenReturn(1L);
        UpdateApplicationStatusRequest request = UpdateApplicationStatusRequest.builder()
                .expectedStatus(ApplicationStatus.INTERVIEWING)
                .status(ApplicationStatus.HIRED)
                .decisionNote("Đạt yêu cầu")
                .build();

        CustomException exception = assertThrows(CustomException.class,
                () -> applicationService.updateApplicationStatus(recruiterUser, application.getId(), request));

        assertTrue(exception.getMessage().contains("tuyển đủ"));
        verify(jobRepository).findByIdForUpdate(job1.getId());
        verify(applicationRepository, never()).save(any());
        verify(auditLogRepository, never()).save(any());
    }

    @Test
    @DisplayName("Case C: Candidate applies to another job -> Allowed")
    void testCandidateAppliesToAnotherJob_Allowed() {
        SubmitApplicationRequest request2 = new SubmitApplicationRequest();
        request2.setJobId(job2.getId());
        request2.setCvId(cv.getId());

        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job2.getId())).thenReturn(Optional.of(job2));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
        when(applicationRepository.existsByJobIdAndCandidateId(job2.getId(), candidate.getId())).thenReturn(false);

        Application mockApp2 = Application.builder().job(job2).candidate(candidate).appliedCv(cv)
                .status(ApplicationStatus.SUBMITTED).build();
        mockApp2.setId(UUID.randomUUID());
        when(applicationRepository.save(any(Application.class))).thenReturn(mockApp2);

        ApplicationResponse response = applicationService.submitApplication(candidateUser, request2);

        assertNotNull(response);
        assertEquals(job2.getId(), response.getJobId());
        verify(applicationRepository, times(1)).save(any(Application.class));
    }
    private void submitLookup() {
        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findByIdForApply(job1.getId())).thenReturn(Optional.of(job1));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
    }

    @Test void staleCvVersionRejectsBeforeAnySnapshotOrAiWork() {
        submitLookup();
        request1.setExpectedCvVersionId(UUID.randomUUID());
        var error = assertThrows(com.platform.recruitment.common.CustomException.class,
                () -> applicationService.submitApplication(candidateUser, request1));
        assertEquals(com.platform.recruitment.common.ErrorCode.CONCURRENT_MODIFICATION, error.getErrorCode());
        verify(applicationRepository, never()).save(any());
        verifyNoInteractions(snapshotRepository, matchingEngineService);
    }

    @Test void staleJdRevisionRejectsBeforeSave() {
        submitLookup();
        request1.setExpectedJobRevision("stale-revision");
        var error = assertThrows(com.platform.recruitment.common.CustomException.class,
                () -> applicationService.submitApplication(candidateUser, request1));
        assertEquals(com.platform.recruitment.common.ErrorCode.CONCURRENT_MODIFICATION, error.getErrorCode());
        verify(applicationRepository, never()).save(any());
        verifyNoInteractions(snapshotRepository, matchingEngineService);
    }

    @Test void missingMandatoryJdPinCannotReportSubmissionSuccess() {
        submitLookup();
        var lifecycle = mock(com.platform.recruitment.embedding.VersionedEmbeddingLifecycle.class);
        org.springframework.test.util.ReflectionTestUtils.setField(applicationService, "vectorLifecycle", lifecycle);
        assertThrows(IllegalStateException.class, () -> applicationService.submitApplication(candidateUser, request1));
        verify(applicationRepository, never()).save(any());
        verifyNoInteractions(snapshotRepository, matchingEngineService);
    }

    @Test void previewStillRequiresCandidateOwnershipWithoutConsent() {
        assertThrows(com.platform.recruitment.common.ResourceNotFoundException.class,
                () -> applicationService.previewApplication(candidateUser, request1));
        verify(candidateProfileRepository).findByUserId(candidateUser.getId());
        verifyNoInteractions(jobRepository, matchingEngineService, snapshotRepository);
    }

    @Test void previewRequiresEntitlementBeforeInvokingMatching() {
        request1.setAiAnalysisConsent(true);
        when(candidateProfileRepository.findByUserId(candidateUser.getId())).thenReturn(Optional.of(candidate));
        when(jobRepository.findById(job1.getId())).thenReturn(Optional.of(job1));
        var access = mock(com.platform.recruitment.product.AiScreeningAccessService.class);
        applicationService.setAiScreeningAccess(access);
        when(access.evaluate(job1, true)).thenReturn(new com.platform.recruitment.product.AiScreeningAccessService.Access(false,
                "PACKAGE_NOT_ELIGIBLE", "Not eligible", false, "STANDARD", false));
        var error = assertThrows(com.platform.recruitment.common.CustomException.class,
                () -> applicationService.previewApplication(candidateUser, request1));
        assertEquals(com.platform.recruitment.common.ErrorCode.ACCESS_DENIED, error.getErrorCode());
        verifyNoInteractions(matchingEngineService, snapshotRepository, applicationRepository);
    }
}
