# H0 — Bàn giao Hợp đồng API Ban đầu cho Gia Khang

- **Nguồn sự thật:** `docs/API_CONTRACT.md`, `docs/DOMAIN_RULES.md`, code thực tế tại revision `dbcf6f74963d4bd20bee53ac864ce6a3905c7391` (+ fix Ngày 1 `VK-APPLY-01`).
- **Quy ước phản hồi chung:** `ApiResponse<T>` gồm `{ success: boolean, message?: string, data?: T, error?: { code: string, message: string } }`.

## 1. Nhóm Job & Quyền AI Screening
- `GET /api/v1/jobs`, `GET /api/v1/jobs/{id}` (Public, chỉ `PUBLISHED`/`CLOSED`, công ty `ACTIVE`):
  - Trả về `aiScreeningAvailable: boolean`, `applicationRevision: string`, `responsibilities: string[]`, `salaryCurrency`, `salaryPeriod`, `salaryNegotiable`.
  - **Quy tắc entitlement:** Doanh nghiệp bật AI qua gói dịch vụ (`MID_ECO_PLUS`, `MID_MAX`, hoặc `HrDemoAiService` khi `app.demo.hr-ai.enabled=true`). Tin cũ có `aiScreeningAvailable = false` vẫn nhận đơn nhưng không sinh điểm AI.
- `GET /api/v1/recruiter/jobs/{id}`, `DELETE /api/v1/jobs/{id}` (HR owning company; chỉ xóa `DRAFT`).

## 2. Nhóm CV Candidate (Upload / Draft / Confirm / Attachments)
- `POST /api/v1/candidate/cv/upload` -> `201 Created` (tạo `DRAFT`, giữ file gốc SHA-256 bất biến).
- `PATCH /api/v1/candidate/cvs/{id}/metadata` -> `200 OK` (đổi `title`, tối đa 255 ký tự).
- `GET /api/v1/candidate/cvs/{id}/draft` / `PUT /api/v1/candidate/cvs/{id}/draft` -> `200 OK` (trạng thái `DRAFT`).
- `POST /api/v1/candidate/cvs/{cvId}/confirm` -> `200 OK` (chuyển `CONFIRMED`, cho phép matching; sửa sau khi confirm tạo draft mới).
- `POST /api/v1/candidate/cvs/{cvId}/attachments` -> `201 Created` (`400 INVALID_ITEM_ID`, `403`, `404 ITEM_NOT_FOUND`, `413`, `415`).
- `GET /api/v1/candidate/cvs/{cvId}/attachments/{attachmentId}` -> `200 OK` (owner / HR cùng company có snapshot / Admin).
- `DELETE /api/v1/candidate/cvs/{cvId}/attachments/{attachmentId}` -> `200 OK` (chỉ khi `DRAFT`).

## 3. Nhóm Ứng tuyển, Preview & Chấm lại (Application / Rescore)
- `POST /api/v1/candidate/match/{jobId}?cvId=...` (và `POST /api/v1/candidate/applications/match-preview`) -> `200 OK`:
  - Preview không lưu đơn. Chỉ hoạt động khi `aiScreeningAvailable === true` và CV đã `CONFIRMED` (nếu `DRAFT` -> `400`).
- `POST /api/v1/candidate/applications`:
  - Nhận `jobId`, `cvId`, tùy chọn `expectedCvVersionId`, `expectedJobRevision`.
  - `aiAnalysisConsent` lịch sử **không còn** chặn AI screening khi `aiScreeningAvailable === true`.
  - Lỗi chuẩn: `409 Conflict` với `error.code = DUPLICATE_APPLICATION` (trùng đơn) hoặc `CONCURRENT_MODIFICATION` (revision CV/JD đã đổi).
- `POST /api/v1/recruiter/jobs/{id}/matching/rescore` -> `202 Accepted` (`ApiResponse<Integer>` số đơn được xếp hàng).
- `POST /api/v1/recruiter/jobs/{id}/applications/{applicationId}/matching/rescore` -> `202 Accepted` (`ApiResponse<Integer>` `0` hoặc `1`).
  - **Cập nhật VK-APPLY-01:** Bỏ cổng `ai_analysis_consent = true`; chỉ yêu cầu `ai_scoring_eligible_snapshot = true`, `status <> 'WITHDRAWN'`, `ai_dispatch_pending = false`, có pinned CV/JD `embedding_text`, và không có job `MATCH` đang `QUEUED`/`RUNNING`.
- `POST /api/v1/jobs/{id}/matching/recalculate` -> `200 OK` (`ApiResponse<Integer>` >= 0).
- `POST /api/v1/recruiter/applications/{applicationId}/matching/recalculate` -> `200 OK`.

## 4. Nhóm Xếp hạng & Đánh giá HR
- `GET /api/v1/jobs/{id}/ranking` (qua `CandidateRankingService.getRankedCandidatesPage`):
  - Trả về `PageResponse<CandidateRankingResponse>` với `rank` toàn cục ổn định, ưu tiên `PGVECTOR_READY`, `requiredSkillsMissing ASC`, `overallScore DESC`, `coreScore DESC`, `candidateId ASC`.
  - Loại bỏ `STALE_POLICY`, `INSUFFICIENT_DATA`, `aiScoringEligibleSnapshot = false`, và hồ sơ `quick-apply-v1` chưa consent (`aiAnalysisConsent = false`); giữ legacy (`aiConsentVersion IS NULL`) và `employer-ai-v1`.
- `POST /api/v1/recruiter/applications/{id}/decision` -> `200 OK` (nhận `expectedStatus`; stale trả `409`).
- `GET /api/v1/recruiter/applications/{id}/audit` -> `200 OK`.

## 5. Nhóm OAuth & Session
- `GET /api/v1/auth/oauth/{google|github|linkedin}/start?next=...`
- `GET /api/v1/auth/oauth/{google|github|linkedin}/callback`
- `POST /api/v1/auth/oauth/exchange` (hỗ trợ header `X-MidCV-Session: cookie`)
- `POST /api/v1/auth/oauth/{google|github|linkedin}/link`, `GET /api/v1/auth/oauth/github/connection`
- `POST /api/v1/auth/oauth/registration-profile`, `POST /api/v1/auth/oauth/complete` (`READY` hoặc `EMAIL_VERIFICATION_REQUIRED`).
