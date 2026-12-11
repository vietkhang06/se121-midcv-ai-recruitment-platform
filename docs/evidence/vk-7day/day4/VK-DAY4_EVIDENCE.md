# VK-DAY4 Verification Evidence (09/12/2026)

## 1. Phase A — Đóng các blocker Ngày 1–3
- **A1 (Runtime & Disposable Postgres):**
  - Container `airecruit-postgres-pgvector` Up (port `5432`), Flyway validated 51 migrations trên `midcv_disposable_test`.
  - `mvn "-Dtest=RescorePostgresIntegrationTest,GitHubProcessingSchemaDatabaseIntegrationTest" test`: **9/9 PASS** (`0` failures, `0` errors, `0` skipped).
  - `mvn "-Dtest=*Cv*,*CV*,*Jd*" test` chạy 2 lần liên tiếp: **104/104 PASS x 2** (`VK-CV-02` **VERIFIED**).
- **A2 (Hosted LLM Auth):**
  - Gateway `http://localhost:20128/v1/models` -> `200`, nhưng `POST /v1/chat/completions` (`ag/gemini-3.8-flash-tiered`) -> **`HTTP 401 invalid_api_key`**. Giữ `VK-PROVIDER-01` & `VK-JD-04` là **BLOCKED** (không thay bằng Ollama).
- **A4 (`VK-VECTOR-01`):**
  - `PgvectorLiveDisposablePostgresTest` (env-driven `MIDCV_RUN_DISPOSABLE_DB_TESTS=true`, fail-closed DB name guard, `bge-m3:latest` 1024-dim live embeddings từ `http://localhost:11434/v1` lưu vào `document_versions` và tính `PgvectorCosineSimilarity`): **1/1 PASS**.
- **A5 (Module Boundaries):** Đã truy nguyên đủ `7` repo accesses + `3` cyclic edges tại [ARCHITECTURE_FINDINGS.md](./ARCHITECTURE_FINDINGS.md).

## 2. Tái xác minh Ngày 3
- `mvn "-Dtest=ApplicationDuplicateProtectionTest,ApplicationSnapshotImmutableTest,ApplicationSnapshotVersionTest,ExplainableMatchingIntegrityTest,GoldenMatchingCasesTest,MatchingDeterministicRepeatabilityTest" test`: **28/28 PASS**.

## 3. Phase B — Kết quả kiểm thử Ngày 4
- **GitHub (`VK-GITHUB-01..03`):**
  - Backend: `ApplicationGithubEvidenceServiceTest,GitHubDeepVerificationTest,GitHubEntityPersistenceTest,GitHubHardenedSignalTest,GitHubPipelineIntegrationTest,GitHubPipelineRemediationTest` -> **35/35 PASS**.
- **HR Decisions & Company (`VK-HR-01`):**
  - Backend: `CandidateRankingAndRecruiterDecisionIntegrationTest,CompanyVerificationAndOperationalStatusTest,CompanyVerificationRuleTest,CompanyVerificationWorkflowTest` -> **24/24 PASS**.
- **AI Worker (`VK-GITHUB-01..02`, `VK-TAX-01`, `VK-GAP-01`, `VK-MATCH-*`, `VK-EVAL-01`):**
  - `pytest tests/test_github_analyzer.py tests/test_github_pipeline.py tests/test_github_public_activity_provenance.py tests/test_phase7_github_verification_acceptance.py tests/test_phase8_skill_gap_roadmap_acceptance.py tests/test_normalizer.py tests/test_phase4_taxonomy_normalization_acceptance.py tests/test_phase5_target_jd_matching_acceptance.py tests/test_phase6_deterministic_scoring_acceptance.py tests/test_real_evaluator_adapter.py -v` -> **44/44 PASS**.
  - `pytest tests/test_taxonomy_50_cross_industry.py -v` -> **2/2 PASS** (52 mẫu IT/Marketing/Finance).
- **Dataset (`VK-DATA-01`):** **BLOCKED** — thiếu raw labeling samples & annotation guide từ Gia Khang trên repo.
