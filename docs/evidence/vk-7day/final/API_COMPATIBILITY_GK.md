# Kiểm tra Tương thích API giữa Backend Tích hợp & Frontend (Gia Khang)

- **Nguồn đối chiếu:** `frontend/src/lib/api.ts` trên bản tích hợp (`origin/master` `aea0de3` + thay đổi VK).
- **Trạng thái tương thích:** **KHỚP 100%** ở các hợp đồng API cốt lõi (không phát hiện breaking change DTO/endpoint).

## Chi tiết từng Nhóm API
1. **Rescore (`POST /api/v1/recruiter/jobs/{jobId}/matching/rescore` & `.../applications/{applicationId}/matching/rescore`):**
   - `api.ts:2761-2762` kỳ vọng `ApiEnvelope<number>` (`Number.isSafeInteger(response.data) && response.data >= 0`), khớp với `JobController` trả HTTP `202` kèm `Integer` số đơn mới được xếp hàng.
   - Bản tích hợp giữ `VK-APPLY-01` (bỏ `ai_analysis_consent=true` trên rescore) để HR chấm lại được mọi đơn đủ `ai_scoring_eligible_snapshot=true`.
2. **Application & Match Preview (`POST /api/v1/candidate/applications`, `POST .../match-preview`):**
   - Trả `409 DUPLICATE_APPLICATION` hoặc `CONCURRENT_MODIFICATION` qua `ErrorCode` chuẩn; `QuickApplyModal.tsx` giữ nguyên thông báo mới của PR #69.
   - Bản chụp `application_cv_snapshots` bất biến lúc nộp; `matchScore` giữ `null` / `CHUA_KHA_DUNG` khi chưa đạt `PGVECTOR_READY`.
3. **Matching, Ranking & Evidence (`GET /api/v1/jobs/{jobId}/ranking`, `GET /api/v1/recruiter/applications/{id}`):**
   - Thứ tự xếp hạng giữ nguyên `(PGVECTOR_READY trước, requiredSkillsMissing tăng, -overallScore, -coreScore)` và lọc consent mới / legacy tương thích.
4. **GitHub Evidence & Skill Gap (`GET .../skill-gap`):**
   - Chỉ tính `S_github` khi `IND_TECH` + `ownershipVerified = true` + `githubWeight > 0`; non-tech tự tắt (`S_github = null`, `S_overall = S_core`).
5. **Admin Audit Logs & AI Settings (`/api/v1/admin/audit-logs`, `/api/v1/admin/ai-settings*`):**
   - Giữ nguyên hợp đồng phân trang & filter từ `AdminPortalController` của PR #68/#69.

*Lưu ý: Browser E2E (`Playwright`) trên bản tích hợp vẫn do Gia Khang thực hiện.*
