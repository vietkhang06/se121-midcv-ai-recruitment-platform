# VK-APPLY-01 & VK-APPLY-02 — Sửa & Kiểm chứng Rescore (+ H2 Rescore Handoff)

## 1. VK-APPLY-01 — Sửa điều kiện Rescore (`VERIFIED`)
- **Nguyên nhân gốc:** `ApplicationAiDispatch.requestRescore(UUID jobId, UUID applicationId)` còn giữ điều kiện `AND a.ai_analysis_consent=true` ở dòng 29, mâu thuẫn với Quyết định 02/12/2026 (đã bỏ ở `dispatchOne()` và `promoteOne()`).
- **Tệp đã sửa:**
  - `backend/src/main/java/com/platform/recruitment/application/ApplicationAiDispatch.java` (bỏ `AND a.ai_analysis_consent=true`, giữ nguyên `ai_scoring_eligible_snapshot=true`, `status<>'WITHDRAWN'`, `ai_dispatch_pending=false`, pinned CV/JD `embedding_text` non-empty, và `NOT EXISTS` `MATCH` `QUEUED`/`RUNNING`).
  - `backend/src/test/java/com/platform/recruitment/ApplicationAiLifecycleTest.java` (thêm test `requestRescoreDoesNotGateOnLegacyConsent`).
- **Kiểm thử:** `mvn "-Dtest=ApplicationAiLifecycleTest" test` -> **8/8 PASS** (exit code `0`).

## 2. VK-APPLY-02 — Ma trận kiểm thử trên PostgreSQL thật (`VERIFIED`)
- **Tệp test tích hợp:** `backend/src/test/java/com/platform/recruitment/application/RescorePostgresIntegrationTest.java`
- **Database thật:** `jdbc:postgresql://localhost:5432/airecruit_db` (tự tạo & dọn sạch fixture sau test, không chạm dữ liệu thật).
- **Lệnh chạy:** `mvn "-Dtest=ApplicationAiLifecycleTest,RescorePostgresIntegrationTest" test` -> **9/9 PASS** (`0` failures, `0` errors, `0` skipped, exit code `0`).
- **Kết quả theo ma trận 10 ca:**
  1. Omitted legacy consent (`ai_consent_version = null`, `ai_analysis_consent = false`) -> **PASS** (được xếp hàng `ai_dispatch_pending = true`).
  2. Legacy consent = `false` (`employer-ai-v1`) -> **PASS** (được xếp hàng).
  3. Legacy consent = `true` (`quick-apply-v1`) -> **PASS** (được xếp hàng).
  4. Valid first-time rescore -> **PASS** (`requestRescore` trả về `3`, `dispatchOne()` chuyển thành `3` `MATCH` jobs `QUEUED` và reset `ai_dispatch_pending = false`).
  5. Repeated rescore while processing (`ai_dispatch_pending = true` và khi `MATCH` đang `QUEUED`) -> **PASS** (trả về `0`, không xếp hàng trùng).
  6. Withdrawn application (`WITHDRAWN`) -> **Ghi chú schema:** Check constraint `applications_status_check` của PostgreSQL hiện tại chỉ cho phép 7 trạng thái `SUBMITTED, REVIEWED, MATCHED, SHORTLISTED, INTERVIEWING, HIRED, REJECTED` (không có `WITHDRAWN`); guard `status <> 'WITHDRAWN'` được kiểm chứng tại `ApplicationAiLifecycleTest` (`matchWorkerRechecksWithdrawalAfterGithubObservation` và `requestRescoreDoesNotGateOnLegacyConsent`).
  7. Cross-tenant request (`JobMatchingPolicyService.queueRescore` từ HR công ty khác) -> **PASS** (ném `UnauthorizedAccessException` / HTTP `403`, không thay đổi DB).
  8. Missing AI entitlement (`ai_scoring_eligible_snapshot = false`) -> **PASS** (không xếp hàng).
  9. Invalid/missing snapshot (`embedding_text` rỗng) -> **PASS** (không xếp hàng).
  10. Concurrent/repeated dispatch -> **PASS** (chỉ tồn tại đúng 1 `MATCH` job `QUEUED` cho mỗi đơn đủ điều kiện).

## 3. Phần Rescore của Bàn giao H2 cho Gia Khang
- **Endpoints:**
  - `POST /api/v1/recruiter/jobs/{id}/matching/rescore` -> `202 Accepted`, `ApiResponse<Integer>` (số đơn đã xếp hàng, `>= 0`).
  - `POST /api/v1/recruiter/jobs/{id}/applications/{applicationId}/matching/rescore` -> `202 Accepted`, `ApiResponse<Integer>` (`0` hoặc `1`).
- **Hành vi hợp đồng:** Không còn phụ thuộc `aiAnalysisConsent`; trả `403` nếu HR không thuộc công ty sở hữu JD; trả `0` (idempotent) nếu đơn đang `ai_dispatch_pending=true` hoặc đã có tác vụ `MATCH` ở trạng thái `QUEUED`/`RUNNING`.
