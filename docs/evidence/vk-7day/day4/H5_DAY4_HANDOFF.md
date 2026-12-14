# H5 — Day 4 Handoff: Auth, HR Decisions, GitHub Evidence, Taxonomy & Skill Gap

- **Ngày cập nhật:** 2026-12-09T08:30:00+07:00
- **Người bàn giao:** Việt Khang (Backend / AI Worker / Database)
- **Người nhận:** Gia Khang (Frontend / QA / Canonical Dataset)

## 1. Hợp đồng & hành vi Backend / AI Worker đã nghiệm thu

### 1.1 GitHub Evidence & Scoring (`VK-GITHUB-01..03`)
- **Ownership & OAuth:** Chỉ tính `S_github` khi `ownershipVerified = true`, JD thuộc ngành kỹ thuật (`IND_TECH`, loại trừ vị trí non-coding) và `githubWeight > 0`.
- **Non-technical / Non-coding Fallback:** Với JD Marketing/Sales/Finance hoặc IT non-coding, `S_github = null` và `S_overall = S_core`.
- **Rate-limit resilience:** Khi GitHub API trả `RATE_LIMITED`, giữ dữ liệu repo hợp lệ của lần đồng bộ trước cho cùng tài khoản và trả trạng thái làm mới / `retryAfter`.
- **No PAT in UI:** Không yêu cầu ứng viên nhập PAT thủ công (`test_authentication_integrity_no_pat_field` PASS).

### 1.2 HR Decisions & Company Verification (`VK-HR-01`)
- Doanh nghiệp bị `SUSPENDED` hoặc chưa được `VERIFIED` sẽ bị `SuspensionGuard` / policy chặn thao tác recruiter tương ứng.
- `CandidateRankingAndRecruiterDecisionIntegrationTest` (7/7) & `CompanyVerification*` (17/17) xác nhận luồng quyết định tuyển dụng, phân trang ranking và kiểm soát tenant.

### 1.3 Skill Gap & Roadmap (`VK-GAP-01`)
- Endpoint Backend: `GET/POST` qua `CandidateApplicationController.skillGap` -> `AiWorkerClient.skillGap` -> AI Worker `POST /matching/skill-gap-and-roadmap`.
- Phân loại 5 nhóm gap chuẩn (`SkillGapItem`) và sinh roadmap theo khoảng trống thực tế, không tự chèn kỹ năng ngoài dữ liệu (`test_anti_auto_injection_rule` PASS), hỗ trợ cả ngoài ngành IT (`test_roadmap_uses_real_gaps_and_works_outside_technology` PASS).

### 1.4 Taxonomy Normalization (`VK-TAX-01`)
- `normalizer.py` & `TaxonomyNormalizer`: Chuẩn hóa alias song ngữ (VI/EN), bảo toàn ranh giới các cặp dễ nhầm (`Java` != `JavaScript`, `C` != `C++`, `Go` != `Google Analytics 4`).
- Lưu ý cho Gia Khang / Phase sau: `ai-worker/app/services/taxonomy_normalizer.py` `TAXONOMY_CATALOG` hiện chứa 26 mục IT in-memory, trong khi danh mục `MARKETING` và `FINANCE` nằm trong DB migration `V20__user_favorite_skills_and_industry_catalog.sql` và `normalizer.py`.

## 2. Yêu cầu bàn giao từ Gia Khang cho H4 (`VK-DATA-01`)
- Hiện `VK-DATA-01` đang **BLOCKED** vì trên repo chưa có bộ raw samples chưa gán nhãn và hướng dẫn gán nhãn (annotation guide) của Gia Khang.
- Đề nghị Gia Khang gửi:
  1. File raw samples (CV/JD pairs chưa kèm nhãn đáp án).
  2. Tài liệu rubric / annotation guide chuẩn để Việt Khang gán nhãn độc lập `labels_vk.json` và đối soát với `labels_gk.json` ở Ngày 5.
