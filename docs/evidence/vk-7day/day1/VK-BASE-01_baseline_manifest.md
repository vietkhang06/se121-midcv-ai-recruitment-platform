# VK-BASE-01 — Baseline Manifest

- **Task ID:** `VK-BASE-01`
- **Trạng thái:** `VERIFIED`
- **Thời gian thực hiện:** 2026-12-08T13:45:07+07:00
- **Git Root:** `C:\Users\Khang\OneDrive\Desktop\SE121\ai-recruitment-platform`
- **Nhánh hiện tại:** `feat/midcv-hr-demo-ai-rescore-admin-ui`
- **Base Commit SHA:** `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`
- **Remote `origin`:** `https://github.com/vietkhang06/se121-midcv-ai-recruitment-platform.git`
- **Kiểm tra `git diff --check`:** `0` (sạch lỗi whitespace/conflict)

## 1. Sai lệch đường dẫn & tài liệu ghi nhận
- Đường dẫn kỳ vọng `D:\UIT-2026_2027_HK1\DoAn1\26.11.2026\se121-midcv-ai-recruitment-platform` **không tồn tại** trên máy hiện tại (`Test-Path = False`); đã dùng đúng Git repo đang mở tại `C:\Users\Khang\OneDrive\Desktop\SE121\ai-recruitment-platform`.
- Tệp `SE121_CONTEXT_VIET_KHANG_7_NGAY.md` **không tồn tại** trong repo hay thư mục lân cận; đã đối chiếu toàn bộ yêu cầu theo `AGENTS.md`, 6 tài liệu SSOT (`docs/CORE_PRODUCT_FLOW.md`, `docs/DOMAIN_RULES.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/ACCEPTANCE_CRITERIA.md`, `docs/API_CONTRACT.md`, `docs/IMPLEMENTATION_PHASES.md`) và danh sách 45 `VK-*` tasks trong Master Prompt.

## 2. Phiên bản Runtime & Dependencies
- **Java:** OpenJDK Temurin `21.0.11+10-LTS`
- **Maven:** Apache Maven `3.9.16`
- **Python:** `3.11.9` (`ai-worker\.venv`)
- **PostgreSQL:** `16.15` (Debian container `airecruit-postgres-pgvector`, port `5432`) + `pgvector 0.8.6`
- **Flyway Migrations:** `V1` đến `V51` đã áp dụng thành công trên `airecruit_db`

## 3. Thay đổi đang tồn tại trước Ngày 1 (đã bảo toàn nguyên vẹn)
- `M backend/src/main/java/com/platform/recruitment/matching/CandidateRankingService.java`
- `M backend/src/main/java/com/platform/recruitment/matching/MatchResultRepository.java`
- `M backend/src/test/java/com/platform/recruitment/CandidateRankingTest.java`
- `R backend/src/test/java/com/platform/recruitment/CVProcessingSseTest.java -> backend/src/test/java/com/platform/recruitment/cv/CVProcessingSseTest.java`
- Nhiều tệp untracked local (`*.patch`, `ai-recruitment-platform.zip`, `docs/audit/*`, `scripts/Retry-MidcvDemoMatch.sql`, `scripts/Test-MidcvEmbedding.py`, v.v.) được giữ nguyên, không xóa.

## 4. Blockers & Rủi ro ban đầu
1. `LLM_PRIMARY_BASE_URL` (`ag/gemini-3.8-flash-tiered`) bị từ chối kết nối (`WinError 10061`) — proxy nội bộ chưa bật trên máy.
2. `scripts/check_module_boundaries.py` trả về `FAIL` (7 repository accesses mới + 3 cyclic edges).
3. `ai-worker`: chạy `pytest` ở root `ai-worker` lỗi collect `scripts/real_llm_smoke_test.py` (`ImportError: cannot import name 'LLMAPIError' from 'app.services.llm_client'`).
