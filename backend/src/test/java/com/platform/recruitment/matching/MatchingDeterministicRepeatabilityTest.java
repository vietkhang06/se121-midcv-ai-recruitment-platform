package com.platform.recruitment.matching;

import com.platform.recruitment.application.Application;
import com.platform.recruitment.application.ApplicationRepository;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.cv.CV;
import com.platform.recruitment.cv.CVRepository;
import com.platform.recruitment.cv.CVVersion;
import com.platform.recruitment.github.GitHubActivitySignal;
import com.platform.recruitment.github.GitHubAssessmentRepository;
import com.platform.recruitment.github.GitHubProfile;
import com.platform.recruitment.github.GitHubProfileRepository;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobRequirement;
import com.platform.recruitment.job.JobRequirementRepository;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.job.RequirementType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

/**
 * VK-MATCH-02: Verifies 100-run deterministic repeatability of MatchingEngineService
 * when CV, JD, policy, vectors, and GitHub snapshot inputs are frozen.
 */
@ExtendWith(MockitoExtension.class)
class MatchingDeterministicRepeatabilityTest {

    @Mock private JobRepository jobRepository;
    @Mock private JobRequirementRepository jobRequirementRepository;
    @Mock private CandidateProfileRepository candidateProfileRepository;
    @Mock private ApplicationRepository applicationRepository;
    @Mock private CVRepository cvRepository;
    @Mock private MatchResultRepository matchResultRepository;
    @Mock private MatchFactorRepository matchFactorRepository;
    @Mock private GitHubProfileRepository gitHubProfileRepository;
    @Mock private GitHubAssessmentRepository gitHubAssessmentRepository;

    private MatchingEngineService matchingEngineService;
    private UUID jobId;
    private UUID candidateId;

    @BeforeEach
    void setUp() {
        GitHubScoringService gitHubScoringService = new GitHubScoringService(gitHubProfileRepository, gitHubAssessmentRepository);
        matchingEngineService = new MatchingEngineService(
                jobRepository, jobRequirementRepository, candidateProfileRepository,
                applicationRepository, cvRepository, matchResultRepository,
                matchFactorRepository,
                new RequiredSkillMatcher(), new PreferredSkillMatcher(),
                new ExperienceMatcher(), new EducationMatcher(),
                new ProjectRelevanceMatcher(), gitHubScoringService
        );

        jobId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        candidateId = UUID.fromString("22222222-2222-2222-2222-222222222222");

        Job job = Job.builder()
                .title("Backend Java Developer")
                .industry("Technology")
                .seniority("Junior")
                .description("Spring Boot PostgreSQL REST API")
                .status(JobStatus.PUBLISHED)
                .build();
        job.setId(jobId);

        List<JobRequirement> reqs = List.of(
                JobRequirement.builder().job(job).skillName("Java").requirementType(RequirementType.REQUIRED).minYearsExp(2).build(),
                JobRequirement.builder().job(job).skillName("Spring Boot").requirementType(RequirementType.REQUIRED).minYearsExp(1).build(),
                JobRequirement.builder().job(job).skillName("Docker").requirementType(RequirementType.PREFERRED).minYearsExp(0).build()
        );

        CandidateProfile candidate = CandidateProfile.builder()
                .fullName("Deterministic Candidate")
                .githubUrl("https://github.com/det-cand")
                .build();
        candidate.setId(candidateId);

        CV cv = CV.builder()
                .candidate(candidate)
                .title("Deterministic CV")
                .status("CONFIRMED")
                .rawText("Java Spring Boot Docker PostgreSQL 3 years experience Bachelor of Software Engineering")
                .build();
        cv.setId(UUID.fromString("33333333-3333-3333-3333-333333333333"));

        String cvJson = """
                {
                  "schema_version": "2.0",
                  "skills": [
                    {"skill_name": "Java", "normalized_name": "Java", "years": 3},
                    {"skill_name": "Spring Boot", "normalized_name": "Spring Boot", "years": 2},
                    {"skill_name": "Docker", "normalized_name": "Docker", "years": 1}
                  ],
                  "work_experience": [
                    {"role": "Java Backend Developer", "duration_months": 36, "description": "Built Java and Spring Boot services"}
                  ],
                  "education": [
                    {"degree": "Bachelor of Software Engineering", "institution": "UIT"}
                  ],
                  "projects": [
                    {"name": "Recruitment Backend", "description": "Java Spring Boot PostgreSQL microservice"}
                  ]
                }
                """;
        CVVersion cvVer = CVVersion.builder()
                .cv(cv)
                .versionNumber(1)
                .title("Deterministic CV v1")
                .status("CONFIRMED")
                .rawTextContent(cv.getRawText())
                .structuredJsonContent(cvJson)
                .build();
        cvVer.setId(UUID.fromString("33333333-3333-3333-3333-333333333334"));

        Application application = Application.builder()
                .job(job)
                .candidate(candidate)
                .appliedCv(cv)
                .appliedCvVersion(cvVer)
                .aiAnalysisConsent(true)
                .aiScoringEligibleSnapshot(true)
                .build();
        application.setId(UUID.fromString("44444444-4444-4444-4444-444444444444"));

        GitHubProfile ghProfile = GitHubProfile.builder()
                .candidate(candidate)
                .status("SYNCED")
                .ownershipStatus("OWNED")
                .activitySignal(GitHubActivitySignal.HIGH)
                .build();
        ghProfile.setId(UUID.fromString("55555555-5555-5555-5555-555555555555"));

        when(applicationRepository.findByJobIdAndCandidateId(jobId, candidateId)).thenReturn(Optional.of(application));
        lenient().when(jobRepository.findById(jobId)).thenReturn(Optional.of(job));
        lenient().when(candidateProfileRepository.findById(candidateId)).thenReturn(Optional.of(candidate));
        when(jobRequirementRepository.findByJobId(jobId)).thenReturn(reqs);
        when(gitHubProfileRepository.findByCandidateId(candidateId)).thenReturn(Optional.of(ghProfile));
        when(matchResultRepository.findByApplicationId(application.getId())).thenReturn(Optional.empty());
        when(matchResultRepository.save(any(MatchResult.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    @DisplayName("VK-MATCH-02: 100 consecutive matching runs produce identical deterministic scores and counts")
    void hundredConsecutiveRunsProduceIdenticalDeterministicOutputs() {
        MatchResult baseline = matchingEngineService.calculateAndPersistMatchResult(jobId, candidateId);
        assertNotNull(baseline.getCoreScore());
        assertNotNull(baseline.getOverallScore());

        for (int run = 1; run <= 100; run++) {
            MatchResult current = matchingEngineService.calculateAndPersistMatchResult(jobId, candidateId);
            assertEquals(baseline.getCoreScore(), current.getCoreScore(), "coreScore drifted at run " + run);
            assertEquals(baseline.getGithubScore(), current.getGithubScore(), "githubScore drifted at run " + run);
            assertEquals(baseline.getOverallScore(), current.getOverallScore(), "overallScore drifted at run " + run);
            assertEquals(baseline.getRequiredSkillsMatched(), current.getRequiredSkillsMatched(), "reqMatched drifted at run " + run);
            assertEquals(baseline.getRequiredSkillsMissing(), current.getRequiredSkillsMissing(), "reqMissing drifted at run " + run);
            assertEquals(baseline.getPreferredSkillsMatched(), current.getPreferredSkillsMatched(), "prefMatched drifted at run " + run);
            assertEquals(baseline.getStatus(), current.getStatus(), "status drifted at run " + run);
            assertEquals(baseline.getAiSummary(), current.getAiSummary(), "aiSummary drifted at run " + run);
        }
    }
}
