package com.platform.recruitment.application;

import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.DuplicateApplicationException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.common.ResourceNotFoundException;
import com.platform.recruitment.common.UnauthorizedAccessException;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.cv.CV;
import com.platform.recruitment.cv.CVRepository;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.UUID;

import com.platform.recruitment.cv.CVVersion;
import com.platform.recruitment.cv.CVVersionRepository;
import com.platform.recruitment.matching.CandidateRankingService;
import com.platform.recruitment.matching.MatchResult;
import com.platform.recruitment.matching.MatchResultRepository;
import com.platform.recruitment.matching.MatchingEngineService;
import com.platform.recruitment.matching.MatchScoreResponse;

import java.math.BigDecimal;
import java.util.ArrayList;

@Service
public class ApplicationService {

    private com.platform.recruitment.product.RecruiterEntitlements entitlements;
    @Autowired
    public void setEntitlements(com.platform.recruitment.product.RecruiterEntitlements entitlements) {
        this.entitlements = entitlements;
    }

    private com.platform.recruitment.product.AiScreeningAccessService aiScreeningAccess;
    @Autowired
    public void setAiScreeningAccess(com.platform.recruitment.product.AiScreeningAccessService access) {
        this.aiScreeningAccess = access;
    }

    private com.platform.recruitment.product.RecruiterFeatureAccess featureAccess;
    @Autowired
    public void setFeatureAccess(com.platform.recruitment.product.RecruiterFeatureAccess featureAccess) {
        this.featureAccess = featureAccess;
    }

    private boolean hasProFeatures(com.platform.recruitment.company.Company company) {
        return featureAccess != null ? featureAccess.hasProFeatures(company)
                : company != null && company.hasActiveRecruiterPro();
    }

    private com.platform.recruitment.communication.InboxService inbox;
    @Autowired public void setInbox(com.platform.recruitment.communication.InboxService inbox) { this.inbox=inbox; }
    @Autowired
    private com.platform.recruitment.embedding.VersionedEmbeddingLifecycle vectorLifecycle;

    @Autowired(required = false)
    private com.platform.recruitment.matching.JobMatchingPolicyService aiPolicies;

    private final ApplicationRepository applicationRepository;
    private final ApplicationCVSnapshotRepository snapshotRepository;
    private final JobRepository jobRepository;
    private final CandidateProfileRepository candidateProfileRepository;
    private final RecruiterProfileRepository recruiterProfileRepository;
    private final CVRepository cvRepository;
    private final CVVersionRepository cvVersionRepository;
    private final MatchingEngineService matchingEngineService;
    private final CandidateRankingService candidateRankingService;
    private final MatchResultRepository matchResultRepository;
    private final ApplicationAuditLogRepository auditLogRepository;
    private final com.platform.recruitment.suspension.SuspensionGuard suspensionGuard;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;
    @Autowired private com.platform.recruitment.cv.CVImageSetService cvImageSetService;
    @Autowired private com.platform.recruitment.document.Documents documents;
    @Autowired(required = false) private com.platform.recruitment.auth.OAuthService githubOAuth;

    @Autowired
    public ApplicationService(
            ApplicationRepository applicationRepository,
            ApplicationCVSnapshotRepository snapshotRepository,
            JobRepository jobRepository,
            CandidateProfileRepository candidateProfileRepository,
            RecruiterProfileRepository recruiterProfileRepository,
            CVRepository cvRepository,
            CVVersionRepository cvVersionRepository,
            MatchingEngineService matchingEngineService,
            CandidateRankingService candidateRankingService,
            MatchResultRepository matchResultRepository,
            ApplicationAuditLogRepository auditLogRepository,
            com.platform.recruitment.suspension.SuspensionGuard suspensionGuard) {
        this.applicationRepository = applicationRepository;
        this.snapshotRepository = snapshotRepository;
        this.jobRepository = jobRepository;
        this.candidateProfileRepository = candidateProfileRepository;
        this.recruiterProfileRepository = recruiterProfileRepository;
        this.cvRepository = cvRepository;
        this.cvVersionRepository = cvVersionRepository;
        this.matchingEngineService = matchingEngineService;
        this.candidateRankingService = candidateRankingService;
        this.matchResultRepository = matchResultRepository;
        this.auditLogRepository = auditLogRepository;
        this.suspensionGuard = suspensionGuard;
    }

    public ApplicationService(
            ApplicationRepository applicationRepository,
            ApplicationCVSnapshotRepository snapshotRepository,
            JobRepository jobRepository,
            CandidateProfileRepository candidateProfileRepository,
            RecruiterProfileRepository recruiterProfileRepository,
            CVRepository cvRepository,
            CVVersionRepository cvVersionRepository,
            MatchingEngineService matchingEngineService) {
        this(applicationRepository, snapshotRepository, jobRepository, candidateProfileRepository,
                recruiterProfileRepository, cvRepository, cvVersionRepository, matchingEngineService,
                null, null, null, null);
    }

    @Transactional
    public ApplicationResponse submitApplication(User candidateUser, SubmitApplicationRequest request) {
        if (candidateUser == null || candidateUser.getRole() != com.platform.recruitment.user.Role.CANDIDATE) {
            throw new UnauthorizedAccessException("Chỉ tài khoản ứng viên mới được nộp hồ sơ.");
        }
        if (suspensionGuard != null) {
            suspensionGuard.checkCandidateOperationAllowed(candidateUser);
        }

        CandidateProfile candidate = candidateProfileRepository.findByUserIdForUpdate(candidateUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("CandidateProfile", "userId", candidateUser.getId()));

        Job job = jobRepository.findByIdForApply(request.getJobId())
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", request.getJobId()));

        if (suspensionGuard != null && job.getCompany() != null) {
            suspensionGuard.checkCompanyOperationAllowed(job.getCompany());
        }
        if (job.getCompany() != null && job.getCompany().getOperationalStatus()
                != com.platform.recruitment.company.CompanyOperationalStatus.ACTIVE) {
            throw new CustomException(ErrorCode.COMPANY_SUSPENDED,
                    "Doanh nghiệp hiện không nhận hồ sơ cho tin tuyển dụng này.");
        }

        // Business Rule Enforcement: Candidate can ONLY apply to PUBLISHED jobs
        if (job.getStatus() != JobStatus.PUBLISHED) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR,
                    String.format(
                            "Cannot submit application for job '%s' with status '%s'. Only PUBLISHED jobs accept applications.",
                            job.getTitle(), job.getStatus()));
        }
        com.platform.recruitment.job.JobDeadline.requireOpen(job.getApplicationDeadline());
        if (job.getVacancyCount() != null && job.getVacancyCount() > 0
                && applicationRepository.countByJobIdAndStatus(job.getId(), ApplicationStatus.HIRED)
                >= job.getVacancyCount()) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR,
                    "Tin tuyển dụng đã tuyển đủ số lượng ứng viên.");
        }

        CV cv = cvRepository.findByIdForUpdate(request.getCvId())
                .orElseThrow(() -> new ResourceNotFoundException("CV", "id", request.getCvId()));

        // Ownership check: Candidate must own the selected CV
        if (!cv.getCandidate().getId().equals(candidate.getId())) {
            throw new UnauthorizedAccessException("Candidate does not own the selected CV");
        }

        // Duplicate Application Check
        if (applicationRepository.existsByJobIdAndCandidateId(job.getId(), candidate.getId())) {
            throw new DuplicateApplicationException("Candidate has already submitted an application for this job");
        }

        List<CVVersion> versions = cvVersionRepository.findByCvIdOrderByVersionNumberDesc(cv.getId());
        CVVersion appliedVersion = versions.isEmpty() ? null : versions.get(0);
        com.platform.recruitment.cv.ConfirmedCvInput.requireConfirmed(appliedVersion, candidate.getId());
        requireSelectionRevision(request, job, appliedVersion);
        // Only deterministic, mandatory snapshot writes are allowed before commit.
        boolean aiConsent = Boolean.TRUE.equals(request.getAiAnalysisConsent());
        boolean scoringEligible = aiScreeningAccess == null
                ? job.supportsAiScreening() : aiScreeningAccess.evaluate(job, true).available();
        if (scoringEligible && vectorLifecycle != null) vectorLifecycle.prepareConfirmedCv(appliedVersion, candidateUser.getId(), false);

        // Pin the exact JD regardless of package eligibility, without provider/queue calls.
        UUID appliedJdVersionId = vectorLifecycle == null ? null : vectorLifecycle.prepareJob(job, false);
        if (vectorLifecycle != null && appliedJdVersionId == null)
            throw new IllegalStateException("JD version was not pinned");
        var policy = aiPolicies == null ? com.platform.recruitment.matching.JobMatchingPolicy.createDefaultPolicy(job)
                : aiPolicies.findByJobId(job.getId()).orElseGet(() -> com.platform.recruitment.matching.JobMatchingPolicy.createDefaultPolicy(job));
        String policySnapshot = com.platform.recruitment.matching.ApplicationAiPolicy.encode(policy);

        // Use the submitted CV's explicit handle first. An omitted handle may use the
        // saved profile or linked OAuth account; never substitute for an invalid explicit URL.
        String githubHandle = null;
        if (scoringEligible) {
            String supplied = AppliedCvIdentity.fromSnapshot(ApplicationCVSnapshot.builder()
                    .structuredJsonSnapshot(appliedVersion.getStructuredJsonContent()).build()).githubUrl;
            if (supplied == null || supplied.isBlank()) supplied = candidate.getGithubUrl();
            if ((supplied == null || supplied.isBlank()) && githubOAuth != null) {
                Object login = githubOAuth.githubConnection(candidateUser.getId()).get("login");
                if (login instanceof String value) supplied = value;
            }
            githubHandle = com.platform.recruitment.github.GithubClient.sanitizeUsername(supplied);
        }

        // Atomic Transaction: Create Application + Immutable ApplicationCVSnapshot
        Application application = Application.builder()
                .job(job)
                .candidate(candidate)
                .appliedCv(cv)
                .appliedCvVersion(appliedVersion)
                .appliedJdVersionId(appliedJdVersionId)
                .aiAnalysisConsent(aiConsent)
                .aiConsentAt(aiConsent ? java.time.ZonedDateTime.now() : null)
                .aiConsentVersion("employer-ai-v1")
                .aiScoringEligibleSnapshot(scoringEligible)
                .aiDispatchPending(scoringEligible && vectorLifecycle != null)
                .aiPolicySnapshot(policySnapshot)
                .githubSnapshotContract("public-evidence-v1")
                .githubUsernameSnapshot(githubHandle)
                .status(ApplicationStatus.SUBMITTED)
                .build();
        Application savedApplication = applicationRepository.save(application);

        String rawTextContent = appliedVersion.getRawTextContent() != null ? appliedVersion.getRawTextContent() : "";
        String jsonSnapshotContent = appliedVersion.getStructuredJsonContent();

        ApplicationCVSnapshot snapshot = ApplicationCVSnapshot.builder()
                .application(savedApplication)
                .cvTitle(appliedVersion.getTitle())
                .rawTextSnapshot(rawTextContent)
                .structuredJsonSnapshot(jsonSnapshotContent)
                .build();
        snapshotRepository.save(snapshot);
        // Pin image originals in the same transaction as the application snapshot.
        if (jdbcTemplate != null) jdbcTemplate.update("""
                INSERT INTO application_cv_snapshot_pages(application_id,source_page_id,source_document_version_id,page_order,filename_snapshot,media_type_snapshot,size_bytes_snapshot,sha256_snapshot,extracted_text_snapshot)
                SELECT ?,p.id,v.id,s.page_order,v.filename,v.media_type,v.size_bytes,v.source_sha,p.extracted_text
                FROM cv_version_source_pages s JOIN cv_source_pages p ON p.id=s.source_page_id
                JOIN document_versions v ON v.id=p.document_version_id WHERE s.cv_version_id=? ORDER BY s.page_order
                """, savedApplication.getId(), appliedVersion.getId());

        // The durable dispatch intent is already stored on the application. A separate worker
        // transaction enqueues AI jobs; queue/provider outages cannot roll back this submission.

        if(inbox!=null) inbox.applicationEvent(savedApplication,false);
        return mapToResponse(savedApplication, snapshot);
    }

    /** Read-only preview for the selected confirmed CV; does not create an application. */
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public MatchScoreResponse previewApplication(User candidateUser, SubmitApplicationRequest request) {
        if (suspensionGuard != null) suspensionGuard.checkCandidateOperationAllowed(candidateUser);
        CandidateProfile candidate = candidateProfileRepository.findByUserId(candidateUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("CandidateProfile", "userId", candidateUser.getId()));
        Job job = jobRepository.findById(request.getJobId())
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", request.getJobId()));
        if (job.getStatus() != JobStatus.PUBLISHED) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "Chỉ có thể xem đối sánh cho tin đang đăng.");
        }
        com.platform.recruitment.job.JobDeadline.requireOpen(job.getApplicationDeadline());
        if (suspensionGuard != null && job.getCompany() != null)
            suspensionGuard.checkCompanyOperationAllowed(job.getCompany());
        if (aiScreeningAccess != null && !aiScreeningAccess.evaluate(job, true).available())
            throw new CustomException(ErrorCode.ACCESS_DENIED, "Tin tuyển dụng không đủ điều kiện phân tích AI.");
        CV cv = cvRepository.findById(request.getCvId())
                .orElseThrow(() -> new ResourceNotFoundException("CV", "id", request.getCvId()));
        if (!cv.getCandidate().getId().equals(candidate.getId())) {
            throw new UnauthorizedAccessException("Candidate does not own the selected CV");
        }
        List<CVVersion> versions = cvVersionRepository.findByCvIdOrderByVersionNumberDesc(cv.getId());
        CVVersion version = versions.isEmpty() ? null : versions.get(0);
        com.platform.recruitment.cv.ConfirmedCvInput.requireConfirmed(version, candidate.getId());
        requireSelectionRevision(request, job, version);
        MatchScoreResponse preview = MatchScoreResponse.fromEntity(
                matchingEngineService.previewMatch(job.getId(), candidate.getId(), version.getId()));
        preview.setPreviewScope("CORE_ONLY");
        preview.setCvVersionId(version.getId());
        preview.setJobRevision(com.platform.recruitment.embedding.VersionedEmbeddingLifecycle.applicationRevision(job));
        return preview;
    }

    private static void requireSelectionRevision(SubmitApplicationRequest request, Job job, CVVersion version) {
        if ((request.getExpectedCvVersionId() != null && !request.getExpectedCvVersionId().equals(version.getId()))
                || (request.getExpectedJobRevision() != null && !request.getExpectedJobRevision().equals(
                    com.platform.recruitment.embedding.VersionedEmbeddingLifecycle.applicationRevision(job)))) {
            throw new CustomException(ErrorCode.CONCURRENT_MODIFICATION,
                    "CV hoặc JD đã thay đổi. Hãy tải lại tin tuyển dụng, chọn CV và xác nhận lại trước khi nộp.");
        }
    }

    public static final java.util.Set<String> ALLOWED_APPLICATION_SORT_FIELDS = java.util.Set.of(
            "createdAt", "status", "updatedAt"
    );

    @Transactional(readOnly = true)
    public List<ApplicationResponse> getApplicationsForJob(User recruiterUser, UUID jobId) {
        return getApplicationsForJob(recruiterUser, jobId, 0, 100, "createdAt", "desc").getContent();
    }

    @Transactional(readOnly = true)
    public com.platform.recruitment.common.PageResponse<ApplicationResponse> getApplicationsForJob(
            User recruiterUser, UUID jobId, int page, int size, String sort, String direction) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(recruiterUser);
        }
        RecruiterProfile recruiter = recruiterProfileRepository.findByUserId(recruiterUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("RecruiterProfile", "userId", recruiterUser.getId()));

        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));

        if (!job.getCompany().getId().equals(recruiter.getCompany().getId())) {
            throw new UnauthorizedAccessException("Recruiter does not own the company for this job posting");
        }

        org.springframework.data.domain.Pageable pageable =
                com.platform.recruitment.common.PaginationUtils.createPageable(
                        page, size, sort, direction, ALLOWED_APPLICATION_SORT_FIELDS, "createdAt");

        org.springframework.data.domain.Page<Application> appPage = applicationRepository.findByJobId(jobId, pageable);
        List<Application> appList = (appPage != null) ? appPage.getContent() : applicationRepository.findByJobId(jobId);
        if (appList == null) appList = List.of();
        List<ApplicationResponse> content = appList.stream()
                .map(app -> {
                    ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(app.getId()).orElse(null);
                    return recruiterResponse(recruiterUser, app, snap);
                })
                .toList();
        long total = (appPage != null) ? appPage.getTotalElements() : content.size();
        int totalPages = (appPage != null) ? appPage.getTotalPages() : (total > 0 ? 1 : 0);
        boolean first = (appPage != null) ? appPage.isFirst() : true;
        boolean last = (appPage != null) ? appPage.isLast() : true;
        String sortField = (sort == null || sort.isBlank()) ? "createdAt" : sort;
        String sortDir = (direction == null || direction.isBlank()) ? "desc" : direction.toLowerCase();
        return com.platform.recruitment.common.PageResponse.<ApplicationResponse>builder()
                .content(content)
                .page(page)
                .size(size)
                .totalElements(total)
                .totalPages(totalPages)
                .first(first)
                .last(last)
                .sort(new com.platform.recruitment.common.PageResponse.SortInfo(sortField, sortDir))
                .build();
    }

    @Transactional(readOnly = true)
    public List<ApplicationResponse> getCandidateApplications(User candidateUser) {
        return getCandidateApplications(candidateUser, 0, 100, "createdAt", "desc").getContent();
    }

    @Transactional(readOnly = true)
    public com.platform.recruitment.common.PageResponse<ApplicationResponse> getCandidateApplications(
            User candidateUser, int page, int size, String sort, String direction) {
        CandidateProfile candidate = candidateProfileRepository.findByUserId(candidateUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("CandidateProfile", "userId", candidateUser.getId()));

        org.springframework.data.domain.Pageable pageable =
                com.platform.recruitment.common.PaginationUtils.createPageable(
                        page, size, sort, direction, ALLOWED_APPLICATION_SORT_FIELDS, "createdAt");

        org.springframework.data.domain.Page<Application> appPage = applicationRepository.findByCandidateId(candidate.getId(), pageable);
        List<Application> appList = (appPage != null) ? appPage.getContent() : applicationRepository.findByCandidateId(candidate.getId());
        if (appList == null) appList = List.of();
        List<ApplicationResponse> content = appList.stream()
                .map(app -> {
                    ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(app.getId()).orElse(null);
                    return mapToResponse(app, snap);
                })
                .toList();
        long total = (appPage != null) ? appPage.getTotalElements() : content.size();
        int totalPages = (appPage != null) ? appPage.getTotalPages() : (total > 0 ? 1 : 0);
        boolean first = (appPage != null) ? appPage.isFirst() : true;
        boolean last = (appPage != null) ? appPage.isLast() : true;
        String sortField = (sort == null || sort.isBlank()) ? "createdAt" : sort;
        String sortDir = (direction == null || direction.isBlank()) ? "desc" : direction.toLowerCase();
        return com.platform.recruitment.common.PageResponse.<ApplicationResponse>builder()
                .content(content)
                .page(page)
                .size(size)
                .totalElements(total)
                .totalPages(totalPages)
                .first(first)
                .last(last)
                .sort(new com.platform.recruitment.common.PageResponse.SortInfo(sortField, sortDir))
                .build();
    }

    @Transactional
    public ApplicationResponse updateApplicationStatus(User recruiterUser, UUID applicationId,
            UpdateApplicationStatusRequest request) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(recruiterUser);
        }
        RecruiterProfile recruiter = recruiterProfileRepository.findByUserId(recruiterUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("RecruiterProfile", "userId", recruiterUser.getId()));

        Application application = applicationRepository.findByIdForUpdate(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));

        // Ownership Check: Recruiter can only modify applications for jobs belonging to
        // their company
        if (recruiter.getCompany() == null
                || !application.getJob().getCompany().getId().equals(recruiter.getCompany().getId())) {
            throw new UnauthorizedAccessException("Recruiter does not have permission to manage this application");
        }

        ApplicationStatus previousStatus = application.getStatus();
        if (request.getExpectedStatus() != previousStatus) {
            throw new CustomException(ErrorCode.CONCURRENT_MODIFICATION,
                    "Trạng thái đơn đã thay đổi; hãy tải lại trước khi ra quyết định.");
        }
        if (previousStatus == request.getStatus()) {
            return recruiterResponse(recruiterUser, application,
                    snapshotRepository.findByApplicationId(applicationId).orElse(null));
        }
        previousStatus.validateTransition(request.getStatus(), request.getDecisionNote());
        if (request.getStatus() == ApplicationStatus.HIRED) {
            Job lockedJob = jobRepository.findByIdForUpdate(application.getJob().getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Job", "id", application.getJob().getId()));
            Integer vacancyCount = lockedJob.getVacancyCount();
            if (vacancyCount != null && vacancyCount > 0
                    && applicationRepository.countByJobIdAndStatus(lockedJob.getId(), ApplicationStatus.HIRED)
                            >= vacancyCount) {
                throw new CustomException(ErrorCode.INVALID_STATE_TRANSITION,
                        "Tin tuyển dụng đã tuyển đủ số lượng ứng viên.");
            }
        }
        application.setStatus(request.getStatus());
        Application savedApplication = applicationRepository.save(application);

        // AC-P9-02: Record human decision in Audit Log
        ApplicationAuditLog auditLog = ApplicationAuditLog.builder()
                .application(savedApplication)
                .recruiterUser(recruiterUser)
                .previousStatus(previousStatus)
                .newStatus(request.getStatus())
                .decisionNote(request.getDecisionNote())
                .build();
        auditLogRepository.save(auditLog);

        ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(savedApplication.getId()).orElse(null);
        if(inbox!=null && previousStatus!=savedApplication.getStatus()) inbox.applicationEvent(savedApplication,true);
        return recruiterResponse(recruiterUser, savedApplication, snap);
    }

    @Transactional(readOnly = true)
    public List<ApplicationResponse> getRankedApplicationsForJob(User recruiterUser, UUID jobId,
            BigDecimal minScoreFilter) {
        if (suspensionGuard != null) {
            suspensionGuard.checkRecruiterOperationAllowed(recruiterUser);
        }
        RecruiterProfile recruiter = recruiterProfileRepository.findByUserId(recruiterUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("RecruiterProfile", "userId", recruiterUser.getId()));

        Job job = jobRepository.findById(jobId)
                .orElseThrow(() -> new ResourceNotFoundException("Job", "id", jobId));

        // Ownership Check: Recruiter can only view applications for jobs belonging to
        // their company
        if (recruiter.getCompany() == null || !job.getCompany().getId().equals(recruiter.getCompany().getId())) {
            throw new UnauthorizedAccessException("Recruiter does not own the company for this job posting");
        }

        List<MatchResult> rankedResults = candidateRankingService.getRankedCandidatesForJob(jobId, minScoreFilter);
        List<UUID> rankedAppIds = rankedResults.stream().map(r -> r.getApplication().getId()).toList();

        List<ApplicationResponse> responses = new ArrayList<>();
        for (MatchResult mr : rankedResults) {
            Application app = mr.getApplication();
            ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(app.getId()).orElse(null);
            ApplicationResponse resp = recruiterResponse(recruiterUser, app, snap);
            responses.add(resp);
        }

        // Include any remaining applications for this job if no minScoreFilter is set
        if (minScoreFilter == null) {
            List<Application> allApps = applicationRepository.findByJobId(jobId);
            for (Application app : allApps) {
                if (!rankedAppIds.contains(app.getId())) {
                    ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(app.getId()).orElse(null);
                    responses.add(recruiterResponse(recruiterUser, app, snap));
                }
            }
        }

        return responses;
    }

    @Transactional(readOnly = true)
    public com.platform.recruitment.common.PageResponse<ApplicationResponse> getRankedApplicationsForJob(
            User recruiterUser, UUID jobId, BigDecimal minScoreFilter, int page, int size, String sort, String direction) {
        List<ApplicationResponse> allRanked = getRankedApplicationsForJob(recruiterUser, jobId, minScoreFilter);
        org.springframework.data.domain.Pageable pageable =
                com.platform.recruitment.common.PaginationUtils.createPageable(
                        page, size, sort, direction, ALLOWED_APPLICATION_SORT_FIELDS, "createdAt");

        int start = (int) pageable.getOffset();
        int end = Math.min((start + pageable.getPageSize()), allRanked.size());
        List<ApplicationResponse> pagedContent = (start <= allRanked.size()) ? allRanked.subList(start, end) : List.of();
        org.springframework.data.domain.Page<ApplicationResponse> paged =
                new org.springframework.data.domain.PageImpl<>(pagedContent, pageable, allRanked.size());
        String sortField = (sort == null || sort.isBlank()) ? "createdAt" : sort;
        String sortDir = (direction == null || direction.isBlank()) ? "desc" : direction.toLowerCase();
        return com.platform.recruitment.common.PageResponse.of(paged, sortField, sortDir);
    }

    public static final java.util.Set<String> ALLOWED_AUDIT_LOG_SORT_FIELDS = java.util.Set.of("createdAt", "id");

    @Transactional(readOnly = true)
    public List<ApplicationAuditLogResponse> getApplicationAuditLogs(User recruiterUser, UUID applicationId) {
        return getApplicationAuditLogs(recruiterUser, applicationId, 0, 100, "createdAt", "desc").getContent();
    }

    @Transactional(readOnly = true)
    public com.platform.recruitment.common.PageResponse<ApplicationAuditLogResponse> getApplicationAuditLogs(
            User recruiterUser, UUID applicationId, int page, int size, String sort, String direction) {
        RecruiterProfile recruiter = recruiterProfileRepository.findByUserId(recruiterUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("RecruiterProfile", "userId", recruiterUser.getId()));

        Application application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));

        if (recruiter.getCompany() == null
                || !application.getJob().getCompany().getId().equals(recruiter.getCompany().getId())) {
            throw new UnauthorizedAccessException(
                    "Recruiter does not have permission to view audit logs for this application");
        }

        org.springframework.data.domain.Pageable pageable =
                com.platform.recruitment.common.PaginationUtils.createPageable(
                        page, size, sort, direction, ALLOWED_AUDIT_LOG_SORT_FIELDS, "createdAt");

        org.springframework.data.domain.Page<ApplicationAuditLog> logPage =
                auditLogRepository.findByApplicationId(applicationId, pageable);

        List<ApplicationAuditLog> logList = (logPage != null) ? logPage.getContent()
                : auditLogRepository.findByApplicationIdOrderByCreatedAtDesc(applicationId);
        if (logList == null) logList = List.of();

        List<ApplicationAuditLogResponse> content = logList.stream()
                .map(l -> ApplicationAuditLogResponse.builder()
                        .id(l.getId())
                        .applicationId(l.getApplication().getId())
                        .recruiterUserId(l.getRecruiterUser().getId())
                        .previousStatus(l.getPreviousStatus())
                        .newStatus(l.getNewStatus())
                        .decisionNote(l.getDecisionNote())
                        .createdAt(l.getCreatedAt())
                        .build())
                .toList();

        long total = (logPage != null) ? logPage.getTotalElements() : content.size();
        int totalPages = (logPage != null) ? logPage.getTotalPages() : (total > 0 ? 1 : 0);
        boolean first = (logPage != null) ? logPage.isFirst() : true;
        boolean last = (logPage != null) ? logPage.isLast() : true;

        String sortField = (sort == null || sort.isBlank()) ? "createdAt" : sort;
        String sortDir = (direction == null || direction.isBlank()) ? "desc" : direction.toLowerCase();
        return com.platform.recruitment.common.PageResponse.<ApplicationAuditLogResponse>builder()
                .content(content)
                .page(page)
                .size(size)
                .totalElements(total)
                .totalPages(totalPages)
                .first(first)
                .last(last)
                .sort(new com.platform.recruitment.common.PageResponse.SortInfo(sortField, sortDir))
                .build();
    }

    @Transactional
    public ApplicationResponse getApplicationById(User recruiterUser, UUID applicationId) {
        RecruiterProfile recruiter = recruiterProfileRepository.findByUserId(recruiterUser.getId())
                .orElseThrow(() -> new ResourceNotFoundException("RecruiterProfile", "userId", recruiterUser.getId()));

        Application application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));

        if (recruiter.getCompany() == null
                || !application.getJob().getCompany().getId().equals(recruiter.getCompany().getId())) {
            throw new UnauthorizedAccessException("Recruiter does not have permission to view this application");
        }

        ApplicationCVSnapshot snap = snapshotRepository.findByApplicationId(application.getId()).orElse(null);
        if (entitlements != null) entitlements.view(recruiterUser, applicationId);
        if(inbox!=null) inbox.view(application,recruiterUser);
        ApplicationResponse response = recruiterResponse(recruiterUser, application, snap);
        if (snap != null && response.getSnapshot() != null) {
            response.getSnapshot().setStructuredJsonSnapshot(snap.getStructuredJsonSnapshot());
        }
        if (jdbcTemplate != null && application.getAppliedJdVersionId() != null) {
            var titles = jdbcTemplate.query("SELECT normalized->>'title' FROM document_versions WHERE id=? AND document_id=?",
                    (rs, n) -> rs.getString(1), application.getAppliedJdVersionId(), application.getJob().getId());
            if (!titles.isEmpty()) response.setSubmittedJobTitle(titles.getFirst());
        }
        return response;
    }

    // Candidate reads never consume recruiter entitlements or record a recruiter view.
    private void requireSubmittedCvAccess(User user, UUID applicationId) {
        if (user == null) throw new UnauthorizedAccessException("Authentication required");
        if (user.getRole() == com.platform.recruitment.user.Role.CANDIDATE) {
            applicationRepository.findByIdAndCandidate_User_Id(applicationId, user.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Application", "id", applicationId));
        } else if (user.getRole() == com.platform.recruitment.user.Role.HR) {
            getApplicationById(user, applicationId);
        } else {
            throw new UnauthorizedAccessException("Cannot read submitted CV");
        }
    }

    // HR access also locks rows and records the CV view.
    @Transactional
    public List<java.util.Map<String,Object>> getApplicationSourcePages(User recruiterUser, UUID applicationId) {
        requireSubmittedCvAccess(recruiterUser, applicationId);
        return jdbcTemplate.queryForList("SELECT page_order,filename_snapshot AS filename,media_type_snapshot AS media_type,size_bytes_snapshot AS size_bytes,sha256_snapshot AS source_sha,extracted_text_snapshot AS extracted_text FROM application_cv_snapshot_pages WHERE application_id=? ORDER BY page_order", applicationId);
    }

    @Transactional
    public com.platform.recruitment.cv.DownloadResult getApplicationSourcePage(User recruiterUser, UUID applicationId, int pageOrder) {
        requireSubmittedCvAccess(recruiterUser, applicationId);
        return cvImageSetService.pageContentForApplication(applicationId, pageOrder);
    }

    @Transactional
    public com.platform.recruitment.cv.DownloadResult getApplicationOriginalCv(User recruiterUser, UUID applicationId) {
        requireSubmittedCvAccess(recruiterUser, applicationId);
        var files = jdbcTemplate.queryForList("""
                SELECT stored.storage_key, stored.filename, stored.media_type, stored.source_sha
                FROM applications app
                JOIN cv_versions submitted ON submitted.id = app.applied_cv_version_id
                JOIN candidate_profiles candidate ON candidate.id = app.candidate_id
                JOIN documents source ON source.id = submitted.cv_id AND source.owner_id = candidate.user_id
                JOIN document_versions stored ON stored.document_id = source.id
                WHERE app.id = ? AND source.kind = 'CV' AND stored.storage_key IS NOT NULL
                  AND (stored.id = submitted.id OR
                       (stored.version_no < submitted.version_number AND stored.raw_text IS NOT NULL
                        AND stored.raw_text = submitted.raw_text_content
                        AND 1 = (SELECT count(DISTINCT previous.source_sha)
                            FROM document_versions previous
                            WHERE previous.document_id = source.id AND previous.storage_key IS NOT NULL
                              AND previous.version_no < submitted.version_number
                              AND previous.raw_text = submitted.raw_text_content)))
                ORDER BY (stored.id = submitted.id) DESC, stored.version_no DESC
                LIMIT 1
                """, applicationId);
        if (files.isEmpty()) throw new ResourceNotFoundException("ApplicationOriginalCV", "applicationId", applicationId);

        var file = files.getFirst();
        try {
            byte[] bytes = java.nio.file.Files.readAllBytes(documents.path((String) file.get("storage_key")));
            if (!com.platform.recruitment.document.Documents.shaHex(bytes).equals(file.get("source_sha"))) {
                throw new CustomException(ErrorCode.FILE_STORAGE_FAILED, "Stored CV checksum does not match.");
            }
            return new com.platform.recruitment.cv.DownloadResult(bytes,
                    java.util.Objects.toString(file.get("filename"), "cv-original"),
                    java.util.Objects.toString(file.get("media_type"), "application/octet-stream"));
        } catch (java.nio.file.NoSuchFileException e) {
            throw new ResourceNotFoundException("ApplicationOriginalCV", "applicationId", applicationId);
        } catch (java.io.IOException e) {
            throw new CustomException(ErrorCode.FILE_STORAGE_FAILED, "Unable to read the stored CV.");
        }
    }

    private ApplicationResponse recruiterResponse(
            User recruiterUser, Application application, ApplicationCVSnapshot snapshot) {
        ApplicationResponse response = mapToResponse(application, snapshot);
        var company = application.getJob() == null ? null : application.getJob().getCompany();
        boolean proAccess = hasProFeatures(company);
        var access = aiScreeningAccess == null ? null : aiScreeningAccess.evaluate(application);
        boolean scoringAvailable = access == null
                ? !Boolean.FALSE.equals(application.getAiScoringEligibleSnapshot())
                : access.available();
        response.setAiScoringAvailable(scoringAvailable);
        response.setAiScoringReasonCode(access == null
                ? (scoringAvailable ? "AVAILABLE" : "PACKAGE_NOT_ELIGIBLE") : access.code());
        response.setAiScoringReason(access == null ? null : access.message());
        response.setMatchClassification(com.platform.recruitment.product.AiScreeningAccessService
                .classifyScore(scoringAvailable && "PGVECTOR_READY".equals(response.getMatchCalculationStatus()) ? response.getMatchScore() : null));
        response.setProDetailAvailable(proAccess && scoringAvailable
                && response.getMatchScore() != null);
        response.setRecruiterPlan(company != null && company.hasActiveRecruiterPro() ? "PRO" : "STANDARD");
        response.setDevelopmentProAccess(featureAccess != null && featureAccess.isDevelopmentOverride(company));
        if (!scoringAvailable) response.setMatchScore(null);
        if (!scoringAvailable || (recruiterUser != null
                && recruiterUser.getRole() == com.platform.recruitment.user.Role.HR && !proAccess)) {
            response.redactMatchForStandardPlan();
        }
        return response;
    }

    public ApplicationResponse mapToResponse(Application app, ApplicationCVSnapshot snap) {
        AppliedCvIdentity cvIdentity = AppliedCvIdentity.fromSnapshot(snap);
        ApplicationResponse.SnapshotInfo snapshotInfo = null;
        if (snap != null) {
            snapshotInfo = ApplicationResponse.SnapshotInfo.builder()
                    .cvTitle(snap.getCvTitle())
                    .rawTextSnapshot(snap.getRawTextSnapshot())
                    .snapshotCreatedAt(snap.getSnapshotCreatedAt())
                    .build();
        }

        BigDecimal matchScore = null;
        String matchStatus = Boolean.FALSE.equals(app.getAiScoringEligibleSnapshot()) ? "PACKAGE_NOT_ELIGIBLE" : null;
        if (matchResultRepository != null && matchStatus == null) {
            var matchOpt = matchResultRepository.findByApplicationId(app.getId());
            if (matchOpt.isPresent()) {
                matchStatus = matchOpt.get().getStatus();
                if ("PGVECTOR_READY".equals(matchStatus)) {
                    matchScore = matchOpt.get().getOverallScore();
                }
            }
        }

        String candidateEmail = null;
        String candidatePhone = null;
        String candidateHeadline = null;
        String candidateGithubUrl = null;
        if (app.getCandidate() != null) {
            candidatePhone = app.getCandidate().getPhone();
            candidateHeadline = app.getCandidate().getHeadline();
            candidateGithubUrl = app.getCandidate().getGithubUrl();
            if (app.getCandidate().getUser() != null) {
                candidateEmail = app.getCandidate().getUser().getEmail();
            }
        }

        String processing = ApplicationAiState.resolve(app, matchStatus, jdbcTemplate);
        if (matchStatus == null) matchStatus = processing;
        return ApplicationResponse.builder()
                .aiProcessingStatus(processing)
                .appliedJdVersionId(app.getAppliedJdVersionId())
                .id(app.getId())
                .jobId(app.getJob().getId())
                .jobTitle(app.getJob().getTitle())
                .job(ApplicationJobSummary.from(app.getJob()))
                .candidateId(app.getCandidate().getId())
                .candidateName(app.getCandidate().getFullName())
                .candidateAvatarId(app.getCandidate().getUser() != null ? app.getCandidate().getUser().getAvatarId() : null)
                .candidateEmail(candidateEmail)
                .candidatePhone(candidatePhone)
                .candidateHeadline(candidateHeadline)
                .candidateGithubUrl(candidateGithubUrl)
                .appliedCvFullName(cvIdentity.fullName)
                .appliedCvEmail(cvIdentity.email)
                .appliedCvPhone(cvIdentity.phone)
                .appliedCvHeadline(cvIdentity.headline)
                .appliedCvGithubUrl(cvIdentity.githubUrl)
                .appliedCvId(app.getAppliedCv() != null ? app.getAppliedCv().getId() : null)
                .appliedCvVersionId(app.getAppliedCvVersion() != null ? app.getAppliedCvVersion().getId() : null)
                .appliedCvVersionNumber(app.getAppliedCvVersion() != null ? app.getAppliedCvVersion().getVersionNumber() : null)
                .status(app.getStatus())
                .matchScore(matchScore)
                .matchStatus(matchStatus)
                .matchCalculationStatus(matchStatus)
                .aiAnalysisConsent(app.getAiAnalysisConsent())
                .appliedAt(app.getAppliedAt())
                .snapshot(snapshotInfo)
                .build();
    }
}
