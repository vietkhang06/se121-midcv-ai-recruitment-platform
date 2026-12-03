package com.platform.recruitment.job;

import com.platform.recruitment.common.ApiResponse;
import com.platform.recruitment.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class JobController {

    private final JobService jobService;
    private final com.platform.recruitment.matching.JobMatchingPolicyService jobMatchingPolicyService;

    @GetMapping("/jobs")
    public ResponseEntity<ApiResponse<com.platform.recruitment.common.PageResponse<JobResponse>>> getPublishedJobs(
            @RequestParam(required = false) String industry,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) String location,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String direction) {
        com.platform.recruitment.common.PageResponse<JobResponse> response =
                (query == null && location == null)
                        ? jobService.getPublishedJobs(industry, page, size, sort, direction)
                        : jobService.searchPublishedJobs(industry, query, location, page, size, sort, direction);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @GetMapping("/jobs/{id}")
    public ResponseEntity<ApiResponse<JobResponse>> getJobById(@PathVariable UUID id) {
        JobResponse response = jobService.getJobById(id);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @GetMapping("/recruiter/jobs/{id}")
    public ResponseEntity<ApiResponse<JobResponse>> getRecruiterJob(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id) {
        JobResponse response = jobService.getRecruiterJob(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @GetMapping("/recruiter/jobs")
    public ResponseEntity<ApiResponse<com.platform.recruitment.common.PageResponse<JobResponse>>> getRecruiterJobs(
            @AuthenticationPrincipal User currentUser,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sort,
            @RequestParam(defaultValue = "desc") String direction) {
        com.platform.recruitment.common.PageResponse<JobResponse> response =
                jobService.getRecruiterJobs(currentUser, page, size, sort, direction);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @PostMapping("/jobs/draft")
    public ResponseEntity<ApiResponse<JobResponse>> createDraftJob(
            @AuthenticationPrincipal User currentUser,
            @Valid @RequestBody CreateJobRequest request) {
        JobResponse response = jobService.createDraftJob(currentUser, request);
        return new ResponseEntity<>(ApiResponse.success("Draft job created successfully", response), HttpStatus.CREATED);
    }

    @DeleteMapping("/jobs/{id}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('HR')")
    public ResponseEntity<ApiResponse<Void>> deleteDraftJob(
            @AuthenticationPrincipal User currentUser, @PathVariable UUID id) {
        jobService.deleteDraftJob(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success("Đã xóa tin nháp", null));
    }

    @PostMapping("/jobs/{id}/publish")
    public ResponseEntity<ApiResponse<JobResponse>> publishJob(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id) {
        JobResponse response = jobService.publishJob(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success("Job published successfully", response));
    }

    @PostMapping("/jobs/{id}/close")
    public ResponseEntity<ApiResponse<JobResponse>> closeJob(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id) {
        JobResponse response = jobService.closeJob(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success("Job closed successfully", response));
    }

    @PutMapping("/jobs/{id}")
    public ResponseEntity<ApiResponse<JobResponse>> updateJob(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id,
            @Valid @RequestBody CreateJobRequest request) {
        JobResponse response = jobService.updateJob(currentUser, id, request);
        return ResponseEntity.ok(ApiResponse.success("Job updated successfully", response));
    }

    @GetMapping("/jobs/{id}/matching-policy")
    public ResponseEntity<ApiResponse<com.platform.recruitment.matching.JobMatchingPolicyDto>> getMatchingPolicy(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id) {
        com.platform.recruitment.matching.JobMatchingPolicyDto policy = jobMatchingPolicyService.getPolicy(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success("Lấy cấu hình trọng số đối sánh thành công", policy));
    }

    @PutMapping("/jobs/{id}/matching-policy")
    public ResponseEntity<ApiResponse<com.platform.recruitment.matching.JobMatchingPolicyDto>> updateMatchingPolicy(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id,
            @Valid @RequestBody com.platform.recruitment.matching.JobMatchingPolicyDto dto) {
        com.platform.recruitment.matching.JobMatchingPolicyDto updated = jobMatchingPolicyService.updatePolicy(currentUser, id, dto);
        return ResponseEntity.ok(ApiResponse.success("Cập nhật cấu hình trọng số đối sánh thành công", updated));
    }

    @PostMapping({"/recruiter/jobs/{id}/matching/rescore",
            "/recruiter/jobs/{id}/applications/{applicationId}/matching/rescore"})
    public ResponseEntity<ApiResponse<Integer>> queueMatchingRescore(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id,
            @PathVariable(required = false) UUID applicationId) {
        int count = jobMatchingPolicyService.queueRescore(currentUser, id, applicationId);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(ApiResponse.success(count));
    }

    @PostMapping("/jobs/{id}/matching/recalculate")
    public ResponseEntity<ApiResponse<Integer>> recalculateMatching(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id) {
        int count = jobMatchingPolicyService.recalculateMatching(currentUser, id);
        return ResponseEntity.ok(ApiResponse.success(String.format("Đã tính toán lại điểm đối sánh cho %d hồ sơ ứng tuyển", count), count));
    }
}
