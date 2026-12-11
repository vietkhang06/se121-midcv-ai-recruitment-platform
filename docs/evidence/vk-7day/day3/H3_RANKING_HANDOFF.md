# H3 — Bàn giao Hợp đồng Chấm điểm & Xếp hạng (Ngày 3 — `VK-MATCH-03`)

- **Nguồn sự thật:** `MatchingEngineService.java`, `CandidateRankingService.java`, `MatchResultRepository.java`.
- **Trạng thái:** **READY (Contract & Offline Determinism Verified)** — lưu ý phần live semantic vector trên PostgreSQL (`VK-VECTOR-01`) cần Docker PostgreSQL bật lại để nghiệm thu end-to-end.

## 1. Công thức Điểm & Re-weighting Động (`MatchingEngineService`)
1. **Core Score (`S_core`, thang `0.00..100.00`):**
   - Gồm 6 nhân tố mặc định: Required Skills (40%), Preferred Skills (10%), Experience (25%), Education (10%), Projects (5%–10%), Semantic Similarity (10%–15%) theo `JobMatchingPolicy`.
   - Chỉ các nhân tố `NOT_APPLICABLE` mới được loại khỏi mẫu số khi chuẩn hóa trọng số về `1.0000`. Nhân tố `MISSING_EVIDENCE` giữ nguyên trọng số với điểm `0` để chống lạm phát điểm.
2. **GitHub Supporting Score (`S_github`):**
   - Chỉ áp dụng cho JD kỹ thuật khi `policyGithubActive = true` và `0 <= githubWeight <= 0.15` (tối đa **15%**).
   - Khi thiếu GitHub / không phải ngành IT / chưa xác minh sở hữu: `status = NOT_APPLICABLE`, `githubScore = null`, `S_overall = S_core` (**không phạt điểm 0**).
   - Khi áp dụng: `S_overall = clamp(effCoreWeight * S_core + effGithubWeight * S_github, 0, 100)`.

## 2. Thứ tự Xếp hạng & Trạng thái Kết quả (`CandidateRankingResponse`)
- **Trạng thái hợp lệ trên bảng xếp hạng (`GET /api/v1/jobs/{id}/ranking`):**
  1. `PGVECTOR_READY` được ưu tiên xếp trước mọi trạng thái tạm (`PENDING_VECTOR`).
  2. `requiredSkillsMissing ASC NULLS LAST` (đủ kỹ năng bắt buộc luôn đứng trên thiếu kỹ năng bắt buộc).
  3. `overallScore DESC NULLS LAST`
  4. `coreScore DESC NULLS LAST`
  5. `candidateId ASC` (tie-breaker ổn định)
- **Các bản ghi bị loại khỏi xếp hạng:** `STALE_POLICY`, `INSUFFICIENT_DATA`, `aiScoringEligibleSnapshot = false`, và hồ sơ `quick-apply-v1` có `aiAnalysisConsent = false`. Hồ sơ legacy (`aiConsentVersion IS NULL`) và `employer-ai-v1` được giữ.
