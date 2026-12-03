package com.platform.recruitment.matching;

import com.platform.recruitment.application.Application;
import com.platform.recruitment.application.ApplicationAiDispatch;
import com.platform.recruitment.application.ApplicationRepository;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.common.ResourceNotFoundException;
import com.platform.recruitment.common.UnauthorizedAccessException;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.suspension.SuspensionGuard;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class JobMatchingPolicyService {

    private final JobMatchingPolicyRepository policyRepository;
    private final JobRepository jobRepository;
    private final RecruiterProfileRepository recruiterProfileRepository;
    private final ApplicationRepository applicationRepository;
    private final MatchingEngineService matchingEngineService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.platform.recruitment.github.ApplicationGithubEvidenceService applicationGithub;
    private final SuspensionGuard suspensionGuard;

    // Optional field injection preserves legacy unit-test constructor signatures.
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private MatchResultRepository resultRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.platform.recruitment.worker.JobQueue jobQueue;

    @org.springframework.beans.factory.annotation.Autowired
    private ApplicationAiDispatch applicationAiDispatch;

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    @Transactional(readOnly = true)
    public JobMatchingPolicyDto getPolicy(User user, UUID jobId) {
        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));

        verifyJobOwnership(user, job);

        JobMatchingPolicy policy = policyRepository.findByJobId(jobId)
                .orElseGet(() -> JobMatchingPolicy.createDefaultPolicy(job));

        return JobMatchingPolicyDto.fromEntity(policy);
    }

    @Transactional
    public JobMatchingPolicyDto updatePolicy(User user, UUID jobId, JobMatchingPolicyDto dto) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(user);
        }

        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));

        verifyJobOwnership(user, job);
        validateWeights(dto);
        // Serialize policy updates with submission and scoring of the affected applications.
        if (entityManager != null) entityManager.refresh(job, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        List<Application> affected = new java.util.ArrayList<>(applicationRepository.findByJobId(jobId));
        affected.sort(java.util.Comparator.comparing(Application::getId));
        if (entityManager != null) for (Application app : affected)
            entityManager.refresh(app, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);

        JobMatchingPolicy policy = policyRepository.findByJobId(jobId)
                .orElseGet(() -> JobMatchingPolicy.createDefaultPolicy(job));

        policy.setSkillRequiredWeight(dto.getSkillRequiredWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setSkillPreferredWeight(dto.getSkillPreferredWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setExperienceWeight(dto.getExperienceWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setEducationWeight(dto.getEducationWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setProjectWeight(dto.getProjectWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setSemanticWeight(dto.getSemanticWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setCoreWeight(dto.getCoreWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setGithubWeight(dto.getGithubWeight().setScale(4, RoundingMode.HALF_UP));
        policy.setIsGithubActive(dto.getIsGithubActive() != null ? dto.getIsGithubActive() : true);
        policy.setPolicyVersion(policy.getPolicyVersion() + 1);

        JobMatchingPolicy saved = policyRepository.save(policy);
        // A changed policy invalidates old ranking data. Do not expose historical
        // scores as current until each application has been recalculated.
        if (resultRepository != null) {
            List<MatchResult> existing = resultRepository.findByApplicationJobId(jobId);
            for (MatchResult result : existing) {
                if (!java.util.Objects.equals(result.getPolicyVersion(), saved.getPolicyVersion())) {
                    result.setStatus("STALE_POLICY");
                }
            }
            resultRepository.saveAll(existing);
        }
        // Record a durable rescore intent for new applications; retain the legacy queue contract.
        // Preserve the application CV/JD snapshots; the worker uses pinned versions.
        if (jobQueue != null) {
            for (Application application : affected) {
                if (Boolean.FALSE.equals(application.getAiScoringEligibleSnapshot())) continue;
                if ("quick-apply-v1".equals(application.getAiConsentVersion())
                        && !Boolean.TRUE.equals(application.getAiAnalysisConsent())) continue;
                if (application.getCandidate() == null || application.getCandidate().getUser() == null) {
                    throw new IllegalStateException("Application owner missing during policy invalidation");
                }
                if ("WITHDRAWN".equals(String.valueOf(application.getStatus()))) continue;
                if (application.getAiPolicySnapshot() != null) {
                    // Explicit rescore target; submission policy remains immutable. Worker sees it after commit.
                    application.setAiRequestedPolicySnapshot(ApplicationAiPolicy.encode(saved));
                    application.setAiDispatchPending(true);
                } else {
                    jobQueue.enqueue(application.getCandidate().getUser().getId(), "MATCH", application.getId());
                }
            }
        }
        log.info("Updated JobMatchingPolicy for job {} to version {}; existing results invalidated", jobId, saved.getPolicyVersion());
        return JobMatchingPolicyDto.fromEntity(saved);
    }

    @Transactional
    public int recalculateMatching(User user, UUID jobId) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(user);
        }

        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));

        verifyJobOwnership(user, job);

        List<Application> applications = applicationRepository.findByJobId(jobId);
        int recalculatedCount = 0;

        for (Application app : applications) {
            if ("WITHDRAWN".equals(String.valueOf(app.getStatus()))) continue;
            if (Boolean.FALSE.equals(app.getAiScoringEligibleSnapshot())) continue;
            if ("quick-apply-v1".equals(app.getAiConsentVersion())
                    && !Boolean.TRUE.equals(app.getAiAnalysisConsent())) continue;
            // Same synchronous/atomic failure policy as submit; never return a partial success count.
            matchingEngineService.calculateAndPersistMatchResult(jobId, app.getCandidate().getId());
            recalculatedCount++;
        }

        log.info("Recalculated {} applications for job {}", recalculatedCount, jobId);
        return recalculatedCount;
    }

    @Transactional
    public int queueRescore(User user, UUID jobId, UUID applicationId) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(user);
        }
        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));
        verifyJobOwnership(user, job);
        if (applicationId != null) {
            Application application = applicationRepository.findById(applicationId)
                    .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));
            if (!jobId.equals(application.getJob().getId())) {
                throw new ResourceNotFoundException("Application", "id", applicationId);
            }
        }
        return applicationAiDispatch.requestRescore(jobId, applicationId);
    }

    @Transactional
    public MatchResult recalculateApplication(User user, UUID applicationId) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(user);
        }

        Application app = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));

        verifyJobOwnership(user, app.getJob());

        if ("WITHDRAWN".equals(String.valueOf(app.getStatus()))) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "Không thể chấm lại đơn đã rút.");
        }
        if (Boolean.FALSE.equals(app.getAiScoringEligibleSnapshot())) {
            throw new CustomException(ErrorCode.ACCESS_DENIED, "Tin tuyển dụng không đủ điều kiện phân tích AI.");
        }
        if ("quick-apply-v1".equals(app.getAiConsentVersion())
                && !Boolean.TRUE.equals(app.getAiAnalysisConsent())) {
            throw new CustomException(ErrorCode.ACCESS_DENIED, "Ứng viên chưa đồng ý phân tích CV bằng AI cho đơn này.");
        }

        if (applicationGithub != null) {
            applicationGithub.capture(applicationId);
        }
        return matchingEngineService.calculateAndPersistMatchResult(app.getJob().getId(), app.getCandidate().getId());
    }

    public void validateWeights(JobMatchingPolicyDto dto) {
        if (dto.getSkillRequiredWeight() == null || dto.getSkillPreferredWeight() == null ||
            dto.getExperienceWeight() == null || dto.getEducationWeight() == null ||
            dto.getProjectWeight() == null || dto.getSemanticWeight() == null ||
            dto.getCoreWeight() == null || dto.getGithubWeight() == null) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "Tất cả các trọng số bắt buộc phải được cung cấp.");
        }

        for (BigDecimal value : java.util.List.of(dto.getSkillRequiredWeight(), dto.getSkillPreferredWeight(),
                dto.getExperienceWeight(), dto.getEducationWeight(), dto.getProjectWeight(),
                dto.getSemanticWeight(), dto.getCoreWeight(), dto.getGithubWeight())) {
            if (value.signum() < 0 || value.compareTo(BigDecimal.ONE) > 0) {
                throw new CustomException(ErrorCode.VALIDATION_ERROR, "Weights must be between zero and one");
            }
        }
        if (dto.getGithubWeight().compareTo(new BigDecimal("0.15")) > 0) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "GitHub supporting weight cannot exceed 15%");
        }

        BigDecimal coreSum = dto.getSkillRequiredWeight()
                .add(dto.getSkillPreferredWeight())
                .add(dto.getExperienceWeight())
                .add(dto.getEducationWeight())
                .add(dto.getProjectWeight())
                .add(dto.getSemanticWeight());

        if (coreSum.subtract(BigDecimal.ONE).abs().compareTo(new BigDecimal("0.005")) > 0) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR,
                    String.format("Tổng trọng số các tiêu chí cốt lõi phải bằng 1.0 (hoặc 100%%). Tổng hiện tại: %s", coreSum));
        }

        // The database sum constraint also applies while GitHub is disabled.
        {
            BigDecimal overallSum = dto.getCoreWeight().add(dto.getGithubWeight());
            if (overallSum.subtract(BigDecimal.ONE).abs().compareTo(new BigDecimal("0.005")) > 0) {
                throw new CustomException(ErrorCode.VALIDATION_ERROR,
                        String.format("Tổng trọng số giữa Core CV và GitHub phải bằng 1.0 (hoặc 100%%). Tổng hiện tại: %s", overallSum));
            }
        }
    }

    private void verifyJobOwnership(User user, Job job) {
        if (user.getRole() == Role.ADMIN) {
            return;
        }
        if (user.getRole() != Role.HR) {
            throw new UnauthorizedAccessException("Chỉ nhà tuyển dụng hoặc quản trị viên mới có quyền xem/sửa chính sách đối sánh.");
        }

        RecruiterProfile profile = recruiterProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new UnauthorizedAccessException("Không tìm thấy hồ sơ nhà tuyển dụng."));

        if (profile.getCompany() == null || !profile.getCompany().getId().equals(job.getCompany().getId())) {
            throw new UnauthorizedAccessException("Bạn không có quyền quản lý công việc của doanh nghiệp khác.");
        }
    }
}
