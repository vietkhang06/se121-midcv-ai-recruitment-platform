package com.platform.recruitment;

import com.platform.recruitment.application.*;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.cv.CV;
import com.platform.recruitment.cv.CVCreationPath;
import com.platform.recruitment.cv.CVRepository;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.platform.recruitment.cv.CVVersion;
import com.platform.recruitment.cv.CVVersionRepository;
import com.platform.recruitment.matching.MatchingEngineService;
import java.util.List;

@ExtendWith(MockitoExtension.class)
class ApplicationSnapshotImmutableTest {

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

    @Mock
    private JdbcTemplate jdbcTemplate;

    @InjectMocks
    private ApplicationService applicationService;

    private User candidateUser;
    private CandidateProfile candidateProfile;
    private Job publishedJob;
    private CV originalCV;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(applicationService, "jdbcTemplate", jdbcTemplate);
        candidateUser = User.builder()
                .email("candidate@example.com")
                .passwordHash("hashed")
                .role(Role.CANDIDATE)
                .build();
        candidateUser.setId(UUID.randomUUID());

        candidateProfile = CandidateProfile.builder()
                .user(candidateUser)
                .fullName("Nguyen Van Candidate")
                .build();
        candidateProfile.setId(UUID.randomUUID());

        Company company = Company.builder()
                .name("Verified Tech Corp")
                .verificationStatus(CompanyVerification.VERIFIED)
                .build();
        company.setId(UUID.randomUUID());

        publishedJob = Job.builder()
                .company(company)
                .title("Java Spring Developer")
                .industry("Technology")
                .seniority("Mid")
                .status(JobStatus.PUBLISHED)
                .description("Job description")
                .build();
        publishedJob.setId(UUID.randomUUID());

        originalCV = CV.builder()
                .candidate(candidateProfile)
                .title("Original Java CV v1.0")
                .creationPath(CVCreationPath.BUILDER)
                .rawText("Skill: Java 17, Spring Boot. Experience: 2 Years.")
                .status("CONFIRMED")
                .build();
        originalCV.setId(UUID.randomUUID());

        // AC-P3-04: CVVersion must be CONFIRMED to pass the confirmation gate
        CVVersion version = CVVersion.builder().cv(originalCV).title(originalCV.getTitle()).versionNumber(1).rawTextContent(originalCV.getRawText()).structuredJsonContent("{\"skills\":[\"Java\"]}").status("CONFIRMED").build();
        version.setId(UUID.randomUUID());
        lenient().when(cvVersionRepository.findByCvIdOrderByVersionNumberDesc(any())).thenReturn(List.of(version));
    }

    @Test
    void testSubmitApplication_CreatesImmutableCVSnapshot() {
        SubmitApplicationRequest request = new SubmitApplicationRequest();
        request.setJobId(publishedJob.getId());
        request.setCvId(originalCV.getId());

        when(candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())).thenReturn(Optional.of(candidateProfile));
        when(jobRepository.findByIdForApply(publishedJob.getId())).thenReturn(Optional.of(publishedJob));
        when(cvRepository.findByIdForUpdate(originalCV.getId())).thenReturn(Optional.of(originalCV));
        when(applicationRepository.existsByJobIdAndCandidateId(publishedJob.getId(), candidateProfile.getId())).thenReturn(false);

        when(applicationRepository.save(any())).thenAnswer(invocation -> {
            Application app = invocation.getArgument(0);
            app.setId(UUID.randomUUID());
            return app;
        });

        ArgumentCaptor<ApplicationCVSnapshot> snapshotCaptor = ArgumentCaptor.forClass(ApplicationCVSnapshot.class);

        ApplicationResponse response = applicationService.submitApplication(candidateUser, request);

        assertNotNull(response);
        verify(snapshotRepository, times(1)).save(snapshotCaptor.capture());

        ApplicationCVSnapshot capturedSnapshot = snapshotCaptor.getValue();
        assertEquals("Original Java CV v1.0", capturedSnapshot.getCvTitle());

        ArgumentCaptor<Object[]> pageSnapshotArgs = ArgumentCaptor.forClass(Object[].class);
        verify(jdbcTemplate).update(contains("INSERT INTO application_cv_snapshot_pages"), pageSnapshotArgs.capture());
        assertArrayEquals(new Object[]{applicationId(response), versionId()}, pageSnapshotArgs.getValue());
        assertEquals("Skill: Java 17, Spring Boot. Experience: 2 Years.", capturedSnapshot.getRawTextSnapshot());

        // Simulate Candidate modifying CV in library later
        originalCV.setRawText("Skill: Java 17, Spring Boot, Python, AWS Cloud. Experience: 3 Years.");
        originalCV.setTitle("Updated CV v2.0");

        // The snapshot remains untouched with original raw text snapshot
        assertEquals("Skill: Java 17, Spring Boot. Experience: 2 Years.", capturedSnapshot.getRawTextSnapshot());
        assertEquals("Original Java CV v1.0", capturedSnapshot.getCvTitle());
    }

    private UUID applicationId(ApplicationResponse response) { return response.getId(); }
    private UUID versionId() { return cvVersionRepository.findByCvIdOrderByVersionNumberDesc(originalCV.getId()).get(0).getId(); }

    @Test
    void candidateCanReadOnlyOwnSubmittedImagePageMetadata() {
        UUID applicationId = UUID.randomUUID();
        when(applicationRepository.findByIdAndCandidate_User_Id(applicationId, candidateUser.getId()))
                .thenReturn(Optional.of(Application.builder().candidate(candidateProfile).job(publishedJob).build()));
        var page = java.util.Map.<String, Object>of("page_order", 1, "filename", "page.png");
        when(jdbcTemplate.queryForList(contains("FROM application_cv_snapshot_pages"), eq(applicationId)))
                .thenReturn(List.of(page));
        assertEquals(List.of(page), applicationService.getApplicationSourcePages(candidateUser, applicationId));
        verify(applicationRepository, never()).findById(applicationId);
    }

    @Test
    void candidateCannotReadOtherCandidatesSubmittedFiles() {
        UUID applicationId = UUID.randomUUID();
        when(applicationRepository.findByIdAndCandidate_User_Id(applicationId, candidateUser.getId()))
                .thenReturn(Optional.empty());
        assertThrows(com.platform.recruitment.common.ResourceNotFoundException.class,
                () -> applicationService.getApplicationOriginalCv(candidateUser, applicationId));
        assertThrows(com.platform.recruitment.common.ResourceNotFoundException.class,
                () -> applicationService.getApplicationSourcePages(candidateUser, applicationId));
        assertThrows(com.platform.recruitment.common.ResourceNotFoundException.class,
                () -> applicationService.getApplicationSourcePage(candidateUser, applicationId, 1));
        verifyNoInteractions(jdbcTemplate);
    }
}
