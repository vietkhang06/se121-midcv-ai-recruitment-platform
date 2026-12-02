package com.platform.recruitment.ai;

import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.common.ApiResponse;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.common.ResourceNotFoundException;
import com.platform.recruitment.github.GitHubProfile;
import com.platform.recruitment.github.GitHubProfileRepository;
import com.platform.recruitment.user.User;
import com.platform.recruitment.worker.JobQueue;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/processing")
@RequiredArgsConstructor
public class AiProcessingController {

    private final ProcessingLifecycleService processingLifecycleService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private JobQueue jobQueue;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private CandidateProfileRepository candidateProfileRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private GitHubProfileRepository gitHubProfileRepository;

    @PostMapping("/jobs/{jobId}")
    public ResponseEntity<ApiResponse<String>> triggerJdProcessing(@AuthenticationPrincipal User actor, @PathVariable UUID jobId) {
        processingLifecycleService.processJobDescription(actor, jobId);
        return ResponseEntity.ok(ApiResponse.success("Job Description parsing lifecycle completed", "COMPLETED"));
    }

    /**
     * @deprecated Candidate CV processing is automatically handled via /api/v1/candidate/cvs/upload
     * and PipelineWorker in-process. This legacy endpoint is kept only for API compatibility.
     */
    @Deprecated
    @PostMapping("/cvs/{cvId}")
    public ResponseEntity<ApiResponse<String>> triggerCvProcessing(@AuthenticationPrincipal User actor, @PathVariable UUID cvId) {
        processingLifecycleService.processCvDocument(actor, cvId);
        return ResponseEntity.ok(ApiResponse.success("CV Document parsing lifecycle completed", "COMPLETED"));
    }

    @PostMapping("/candidate/github")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<Map<String, Object>>> triggerGithubProcessing(@AuthenticationPrincipal User currentUser) {
        if (jobQueue != null && candidateProfileRepository != null) {
            CandidateProfile profile = candidateProfileRepository.findByUserId(currentUser.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("CandidateProfile", "userId", currentUser.getId()));

            if (profile.getGithubUrl() == null || profile.getGithubUrl().isBlank()) {
                throw new CustomException(ErrorCode.VALIDATION_ERROR, "Ứng viên chưa cấu hình URL GitHub.");
            }

            UUID jobId = jobQueue.enqueue(currentUser.getId(), "GITHUB_ANALYSIS", profile.getId());
            return ResponseEntity.ok(ApiResponse.success(
                    "Yêu cầu phân tích GitHub đã được đưa vào hàng đợi xử lý nền",
                    Map.of("jobId", jobId.toString(), "status", "QUEUED")
            ));
        }

        // Fallback for tests or environments where JobQueue is not wired
        processingLifecycleService.processCandidateGithub(currentUser.getId());
        return ResponseEntity.ok(ApiResponse.success(
                "Candidate GitHub analysis completed",
                Map.of("status", "COMPLETED")
        ));
    }

    @GetMapping("/candidate/github/status")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getGithubSyncStatus(
            @AuthenticationPrincipal User currentUser,
            @RequestParam(required = false) UUID jobId) {
        Map<String, Object> payload = new LinkedHashMap<>();

        if (jobId != null && jobQueue != null) {
            Map<String, Object> row = jobQueue.authorized(
                    jobId,
                    new JobQueue.Actor(currentUser.getId(), currentUser.getRole().name())
            );
            if (!"GITHUB_ANALYSIS".equals(Objects.toString(row.get("kind"), ""))
                    || !currentUser.getId().equals(row.get("owner_id"))) {
                throw new CustomException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tác vụ đồng bộ GitHub.");
            }
            payload.put("jobId", jobId.toString());
            payload.put("jobState", Objects.toString(row.get("state"), "QUEUED"));
            payload.put("step", row.get("step"));
            payload.put("errorCode", row.get("error_code"));
            payload.put("errorMessage", row.get("error_message"));
        } else if (jobQueue != null) {
            List<Map<String, Object>> jobs = jobQueue.forUser(currentUser.getId());
            jobs.stream()
                    .filter(j -> "GITHUB_ANALYSIS".equals(Objects.toString(j.get("kind"), "")))
                    .findFirst()
                    .ifPresent(latest -> {
                        payload.put("jobId", Objects.toString(latest.get("id"), null));
                        payload.put("jobState", Objects.toString(latest.get("state"), null));
                        payload.put("step", latest.get("step"));
                        payload.put("errorCode", latest.get("error_code"));
                        payload.put("errorMessage", latest.get("error_message"));
                    });
        }

        if (candidateProfileRepository != null && gitHubProfileRepository != null) {
            candidateProfileRepository.findByUserId(currentUser.getId()).ifPresent(candidate -> {
                payload.put("configuredGithubUrl", candidate.getGithubUrl());
                GitHubProfile gh = gitHubProfileRepository.findByCandidateId(candidate.getId()).orElse(null);
                if (gh != null) {
                    payload.put("syncStatus", gh.getStatus());
                    payload.put("ownershipStatus", gh.getOwnershipStatus());
                    payload.put("username", gh.getUsername());
                    payload.put("githubUrl", gh.getGithubUrl());
                    payload.put("syncedAt", gh.getSyncedAt() != null ? gh.getSyncedAt().toString() : null);
                }
            });
        }

        return ResponseEntity.ok(ApiResponse.success("Trạng thái đồng bộ dữ liệu GitHub.", payload));
    }
}
