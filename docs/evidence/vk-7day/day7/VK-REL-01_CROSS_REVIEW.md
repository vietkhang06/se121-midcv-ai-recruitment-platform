# VK-REL-01 — Independent Cross-Review: Candidate-to-HR Journey

- **Ngày đối soát:** 2026-12-09 (Asia/Ho_Chi_Minh)
- **Phạm vi:** Đối soát Backend API / PostgreSQL / Matching / Security (Việt Khang). Phần UI/Browser E2E thuộc quyền sở hữu của Gia Khang (`frontend/src/**`).

## 1. Hành trình 15 bước Candidate → HR

| Bước | Mô tả | Backend / API / DB Status | Browser E2E Status | Bằng chứng |
|---|---|---|---|---|
| 1 | Đăng ký / Đăng nhập | **PASS** (HTTP + Auth) | NOT_RUN (GK) | `AuthServiceTest`, `AuthTokenLifecycleTest` (`32/32`) |
| 2 | Hoàn thiện hồ sơ Candidate | **PASS** | NOT_RUN (GK) | `TaskHttpAcceptanceTest` |
| 3 | Tải lên / tạo CV | **PASS** | NOT_RUN (GK) | `UnifiedCandidateCvIngestionTest`, `*Cv*` (`104/104 x 2`) |
| 4 | Trích xuất & rà soát CV | **PASS** (Offline/Worker) / **BLOCKED** (Hosted LLM) | NOT_RUN (GK) | `CandidateCvConfirmationIntegrationTest`, gateway `:20128` 401 |
| 5 | Xác nhận CV (`CONFIRMED`) | **PASS** | NOT_RUN (GK) | `CVService.confirmCV` + `CVImageSetServiceTest` |
| 6 | Tìm tin tuyển dụng `PUBLISHED` | **PASS** | NOT_RUN (GK) | `JobPublicAccessTest`, `ApplicationUnpublishedJobRuleTest` |
| 7 | Nộp đơn ứng tuyển | **PASS** (HTTP + Postgres) | NOT_RUN (GK) | `ApplicationAiHttpAcceptanceTest` (`201`) |
| 8 | Xác minh bản chụp CV bất biến | **PASS** | — | `ApplicationSnapshotImmutableTest`, `trg_application_snapshot_immutable` |
| 9 | Chạy AI Matching & Pgvector | **PASS** (Live `bge-m3:latest` 1024d) | — | `ApplicationAiHttpAcceptanceTest` (`PGVECTOR_READY`, `89.26`) |
| 10 | Xem điểm & Skill Gap (Candidate) | **PASS** (HTTP `200`) | NOT_RUN (GK) | `GET /api/v1/candidate/applications/{id}`, `skillGapRequest` |
| 11 | Đăng nhập tài khoản HR hợp lệ | **PASS** (HTTP `200`) | NOT_RUN (GK) | `ApplicationAiHttpAcceptanceTest` |
| 12 | HR xem đúng đơn đã nộp | **PASS** (HTTP `200`, điểm khớp Candidate) | NOT_RUN (GK) | `GET /api/v1/recruiter/applications/{id}` |
| 13 | Xem bảng xếp hạng, breakdown & minh chứng | **PASS** | NOT_RUN (GK) | `CandidateRankingAndRecruiterDecisionIntegrationTest` (`7/7`) |
| 14 | Shortlist / Reject theo quyền | **PASS** | NOT_RUN (GK) | `EndToEndCoreProductFlowIntegrationTest` (`3/3`) |
| 15 | Kiểm tra Audit log & đổi trạng thái | **PASS** | NOT_RUN (GK) | `EndToEndCoreProductFlowIntegrationTest`, `AdminModerationApiIntegrationTest` |

## 2. Kịch bản Negative Cases
- CV chưa `CONFIRMED`: **PASS** (`ApplicationDuplicateProtectionTest`).
- Nộp trùng đơn (`DUPLICATE_APPLICATION`): **PASS** (`ApplicationDuplicateProtectionTest` `12/12`).
- CV/JD phiên bản cũ hoặc tin `UNPUBLISHED`: **PASS** (`ApplicationSnapshotVersionTest`, `ApplicationUnpublishedJobRuleTest`).
- Cross-tenant IDOR (Candidate A/B, HR A/B): **PASS** (`SpringSecurityRbacAndMultiTenantIntegrationTest` `16/16`).
- HR / Doanh nghiệp bị đình chỉ (`SUSPENDED`): **PASS** (`SuspensionSecurityEnforcementIntegrationTest` `6/6`).
- Thiếu GitHub / Non-tech JD: **PASS** (`GitHubHardenedSignalTest` `9/9`, `S_github = null`).
- Hosted LLM lỗi `HTTP 401`: **PASS** ở cơ chế fail-fast/lưu trạng thái trung thực; **BLOCKED** ở live hosted LLM (`:20128`).
- Truy cập trái phép tệp / minh chứng: **PASS** (`CVOwnershipTest` `6/6`).
