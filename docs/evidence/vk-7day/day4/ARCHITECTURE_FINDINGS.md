# Architecture & Module Boundary Findings (VK-QA-01 / Stabilization — RESOLVED)

- **Script kiểm tra:** `ai-worker\.venv\Scripts\python.exe scripts/check_module_boundaries.py`
- **Trạng thái hiện tại:** **PASS** (`Existing cross-module repository references: 69; cyclic groups: 1`, `Boundary regression check: PASS`, exit code `0`) — giữ nguyên checker và baseline `docs/architecture/module-debt-baseline.json`, không nới ngưỡng.

## Các vi phạm đã khắc phục bằng Dependency Inversion (Stabilization)
1. **`job -> product`:** Tạo interface `job/PublishedJobHook.java`; `JobService` phụ thuộc `PublishedJobHook`, `HrDemoAiService` implements `PublishedJobHook`.
2. **`application -> worker` & `worker -> application`:** Tạo 2 port trong `common/` (`BackgroundJobQueuePort.java`, `PipelineApplicationDispatcher.java`); `JobQueue` implements `BackgroundJobQueuePort`, `ApplicationAiDispatch` implements `PipelineApplicationDispatcher` và inject `BackgroundJobQueuePort`, `PipelineWorker` inject `PipelineApplicationDispatcher`.
3. **`ai/AiProcessingController -> GitHubProfileRepository`:** Tạo `github/GitHubProfileLookup.java` (`@Service`).
4. **`application/ApplicationService -> JobMatchingPolicyRepository`:** Thêm `findByJobId(UUID)` vào `matching/JobMatchingPolicyService.java` và chuyển `ApplicationService` sang gọi service.
5. **`matching/MatchingEngineService -> ApplicationCVSnapshotRepository`:** Tạo `application/ApplicationSnapshotLookup.java` (`@Service`).
6. **`seed/DemoRecruitmentSeedRunner` (4 repo accesses):** Tạo `user/UserSeedGateway.java`, `company/CompanySeedGateway.java`, `job/JobSeedGateway.java` bọc 4 repository đúng module sở hữu.
