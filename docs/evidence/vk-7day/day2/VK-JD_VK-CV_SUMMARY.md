# Bằng chứng Ngày 2 — JD Processing (`VK-JD-01..04`) & CV Processing (`VK-CV-01..02`)

## 1. JD Processing
- **`VK-JD-01` (Skill Grounding) — `VERIFIED`:**
  - `ai-worker/app/services/jd_parser.py` chỉ chấp nhận `skill_name`/`snippet` xuất hiện nguyên văn trong `raw_description` (`_verifiable_field`, `_verified_requirements`).
  - Kiểm thử: `tests/test_jd_grounding_mid03.py`, `tests/test_phase4_taxonomy_normalization_acceptance.py` PASS.
- **`VK-JD-02` (Required/Preferred Classification) — `VERIFIED`:**
  - `jd_parser.py` tách rõ `required_skills` vs `preferred_skills`, loại trừ snippet đã nằm ở `required_skills` khỏi `preferred_skills` (dòng 80-82).
  - Kiểm thử: `tests/test_jd_parser.py::test_parse_job_description_required_vs_preferred` và `tests/test_phase5_target_jd_matching_acceptance.py::test_jd_decomposition_required_vs_preferred` PASS.
- **`VK-JD-03` (Experience-Unit Normalization) — `VERIFIED`:**
  - **Bug phát hiện & đã sửa:** Dòng 54 của `ai-worker/app/services/jd_parser.py` trước đây gộp `(?:years?|yrs?|năm|tháng)` khiến `"6 tháng kinh nghiệm Java"` bị giữ nguyên `min_years_exp = 6` (6 năm).
  - **Cách sửa:** Tách regex `years?|yrs?|năm` với `months?|mos?|tháng`; quy đổi tháng sang năm nguyên (`months // 12`: `6 tháng -> 0`, `18 months -> 1`, `24 tháng -> 2`).
  - **Kiểm thử:** `pytest tests/test_jd_grounding_mid03.py tests/test_jd_parser.py -v` -> **5/5 PASS** (gồm `test_experience_unit_normalization_months_to_whole_years`).
- **`VK-JD-04` (Parser/Provider Regression) — `BLOCKED` một phần:**
  - Offline regression (`pytest tests/ -k "jd or cv or experience or provenance or taxonomy"`): **83/83 PASS** (`57.14s`).
  - Phần live hosted LLM regression trên `LLM_PRIMARY_BASE_URL` (`localhost:20128`) bị **BLOCKED** do gateway nội bộ chưa bật (`WinError 10061`).

## 2. CV Processing
- **`VK-CV-01` (CV Payload & Provenance) — `VERIFIED`:**
  - `CandidateCvDraftMapperAndProvenanceTest` (`8/8` PASS), `test_cv_anti_fabrication_advanced.py`, `test_cv_non_fabrication.py`, `test_cv_information_extraction.py` PASS.
- **`VK-CV-02` (CV Versions & Source-File Preservation) — `VERIFIED`:**
  - `AuditCvLifecycleRegressionTest` (`7/7`), `CandidateCvConfirmationIntegrationTest`, `CandidateCvDraftAndEvidenceIntegrationTest`, `CVVersionSectionHierarchyTest` (`1/1`), `ConfirmedCvInputTest` (`3/3`) -> tổng **39/39 PASS** (`0` failures, `0` errors, `0` skipped).
  - Ghi chú: Khi chạy batch 103 tests (`mvn "-Dtest=*Cv*,*CV*,*Jd*" test`), `CandidateCvUploadQuotaIntegrationTest.testDeletingCvRestoresSlot` có 1 lần fail timing (`expected: <3> but was: <2>`) do `@SpringBootTest` bật `@Scheduled` `PipelineWorker`; chạy riêng PASS (`1/1`).
