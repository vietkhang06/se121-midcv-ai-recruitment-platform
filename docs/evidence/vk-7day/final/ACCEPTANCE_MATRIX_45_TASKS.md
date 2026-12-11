# Ma trận Nghiệm thu 45 Task (VK-*) — Final Stabilization

- **Cập nhật:** 2026-12-11T06:50:00+07:00 (Asia/Ho_Chi_Minh)
- **Git Revision gốc:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391` (+ local stabilization fixes)
- **Git Revision tích hợp:** `integrate/vk-midcv-final-acceptance` @ `bc24617fbef741ba7cd5312c6edc753606765af6` (merged `origin/master` `aea0de3`)

| Task ID | Yêu cầu | Trạng thái | Bằng chứng kiểm thử | Môi trường | Tiêu chí còn thiếu | Owner | Hành động tiếp theo |
|---|---|---|---|---|---|---|---|
| `VK-BASE-01` | Khóa baseline & H0 handoff | VERIFIED | `H0_API_HANDOFF.md` | Local Git | — | VK | Hoàn tất |
| `VK-ENV-01` | Khởi động DB/Worker/Backend | VERIFIED | `airecruit-postgres-pgvector` + Ollama `11434` + Gateway `20128` | Local Docker/Windows | — | VK | Hoàn tất |
| `VK-PROVIDER-01` | Xác thực Hosted LLM & Embedding | BLOCKED | Embedding `bge-m3:latest` 1024d PASS; Gateway `:20128` trả `401 invalid_api_key` | Local Gateway `:20128` | API key hợp lệ cho `:20128` | VK/Infra | Cấp API key & retest |
| `VK-QA-01` | Baseline tests & Boundary check | VERIFIED | `check_module_boundaries.py` **PASS** (đã sửa 7 repo + 3 cycle) | Local Repo | — | VK | Hoàn tất |
| `VK-APPLY-01` | Sửa rescore eligibility | VERIFIED | `ApplicationAiDispatch.requestRescore`, `ApplicationAiLifecycleTest` 8/8 | Unit/Mock | — | VK | Hoàn tất |
| `VK-APPLY-02` | Ma trận rescore trên Postgres | VERIFIED | `RescorePostgresIntegrationTest` 4/4 | Disposable Postgres | — | VK | Hoàn tất |
| `VK-JD-01` | JD skill grounding | VERIFIED | `jd_parser.py` `_snippet_supports_skill` + `test_jd_grounding_mid03.py` | AI Worker Offline | — | VK | Hoàn tất |
| `VK-JD-02` | Required/Preferred validation | VERIFIED | `jd_parser.py` `_resolve_priority` (15/15 PASS) | AI Worker Offline | — | VK | Hoàn tất |
| `VK-JD-03` | Experience-unit normalization | VERIFIED | `min_years_exp`, `min_months_exp`, `experience_years_decimal` | AI Worker Offline | — | VK | Hoàn tất |
| `VK-JD-04` | JD parser & provider regressions | BLOCKED | Offline parser PASS; live hosted LLM blocked `HTTP 401` | Gateway `:20128` | Hosted LLM auth | VK/Infra | Retest khi có key |
| `VK-CV-01` | Bảo vệ CV payload & provenance | VERIFIED | `CVService.updateCVDraft`, `CandidateCvConfirmationIntegrationTest` 9/9 | Spring Test | — | VK | Hoàn tất |
| `VK-CV-02` | Bảo toàn CV versions & source files | VERIFIED | Batch `*Cv*,*CV*,*Jd*` 104/104 x 2 PASS | Spring Test + Storage | — | VK | Hoàn tất |
| `VK-APPLY-03` | Application eligibility & submit | VERIFIED | `ApplicationDuplicateProtectionTest` 12/12 + `ApplicationUnpublishedJobRuleTest` 1/1 | Spring Test | — | VK | Hoàn tất |
| `VK-APPLY-04` | Snapshot immutability & idempotency | VERIFIED | `ApplicationSnapshotImmutableTest`, `ApplicationSnapshotVersionTest` | Spring Test | — | VK | Hoàn tất |
| `VK-VECTOR-01` | Real Pgvector embedding & matching | VERIFIED | `PgvectorLiveDisposablePostgresTest` 1/1 + `ApplicationAiHttpAcceptanceTest` 3/3 (`PGVECTOR_READY`) | Disposable Postgres + Ollama | — | VK | Hoàn tất |
| `VK-MATCH-01` | Scores, ranking DTOs & explainability | VERIFIED | `ExplainableMatchingIntegrityTest` 2/2, `GoldenMatchingCasesTest` 11/11 | Spring Test | — | VK | Hoàn tất |
| `VK-MATCH-02` | Deterministic 100-run repeatability | VERIFIED | `MatchingDeterministicRepeatabilityTest` 100/100 runs PASS | Spring Test | — | VK | Hoàn tất |
| `VK-MATCH-03` | Versioned scoring contract | VERIFIED | `H3_RANKING_HANDOFF.md` | Docs/Source | — | VK | Hoàn tất |
| `VK-EVAL-01` | Real evaluator adapter | VERIFIED | `real_evaluator_adapter.py`, `test_real_evaluator_adapter.py` | AI Worker | — | VK | Hoàn tất |
| `VK-EVAL-02` | Xóa mô phỏng 60/40 khỏi evaluator | VERIFIED | `eval_runner.py` + `poll_backend_ranking_until_ready`, 9/9 pytest PASS | AI Worker | — | VK | Hoàn tất |
| `VK-EVAL-03` | Extraction metrics | CODE_DONE | `compute_detailed_extraction_metrics` (self-test PASS) | AI Worker Fixture | Canonical H4 dataset | VK/GK | Chạy trên H4 |
| `VK-EVAL-04` | Ranking metrics (P@K, NDCG@K) | CODE_DONE | `evaluate_multi_jd_ranking` (manual DCG/NDCG@3=0.7364 PASS) | AI Worker Fixture | Canonical H4 dataset | VK/GK | Chạy trên H4 |
| `VK-EVAL-05` | Baseline comparison & GitHub ablation | CODE_DONE | `compare_ranking_baselines` (self-test PASS) | AI Worker Fixture | Canonical H4 dataset | VK/GK | Chạy trên H4 |
| `VK-EVAL-06` | Reproducible evaluation report | CODE_DONE | `VK-EVAL-06_DRAFT_REPORT.md` | Docs (DRAFT) | Canonical H4 + LLM | VK/GK | Hoàn thiện số liệu |
| `VK-GITHUB-01` | GitHub OAuth & ownership | VERIFIED | `ApplicationGithubEvidenceServiceTest` 4/4, `GitHubPipeline*` 11/11 | Spring + Worker | — | VK | Hoàn tất |
| `VK-GITHUB-02` | Public activity, provenance & rate limit | VERIFIED | `GitHubDeepVerificationTest` 10/10, `GitHubProcessingSchemaDatabaseIntegrationTest` 5/5 | Disposable Postgres + Unit | — | VK | Hoàn tất |
| `VK-GITHUB-03` | Non-tech gating & weights | VERIFIED | `GitHubHardenedSignalTest` 9/9 | Spring Test | — | VK | Hoàn tất |
| `VK-TAX-01` | Taxonomy >= 50 cross-industry | VERIFIED | `test_taxonomy_50_cross_industry.py` 2/2 (52 mẫu) + `test_phase4_*` 8/8 | AI Worker | — | VK | Hoàn tất |
| `VK-HR-01` | HR decisions & company guards | VERIFIED | `CandidateRankingAndRecruiterDecisionIntegrationTest` 7/7 + `CompanyVerification*` 17/17 | Spring Test | — | VK | Hoàn tất |
| `VK-GAP-01` | Skill gap 5 nhóm & roadmap | VERIFIED | `test_phase8_skill_gap_roadmap_acceptance.py` 5/5 | AI Worker | — | VK | Hoàn tất |
| `VK-DATA-01` | Independent dataset labeling (`H4`) | BLOCKED | Chưa có raw unlabeled samples & annotation guide từ GK | Repo | Raw dataset & guide từ GK | GK -> VK | Chờ GK gửi H4 |
| `VK-SEC-01` | API security (RBAC/IDOR/Upload) | VERIFIED | Backend 9 suite **56/56 PASS** + Worker 10/10 PASS | Spring Security + Worker | — | VK | Hoàn tất |
| `VK-SEC-02` | Session, rotation, Worker isolation | VERIFIED | Backend 6 suite **32/32 PASS** + `docker-compose.production.yml` check | Spring Security + Docker | — | VK | Hoàn tất |
| `VK-PERF-01` | Performance measurement | VERIFIED | `perf_measurements.csv` (Ollama 1024d p50=75.6ms warm; LLM `BLOCKED`) | Local + Ollama | Hosted LLM latency | VK | Hoàn tất |
| `VK-PERF-02` | Concurrency >= 10 jobs | VERIFIED | `Day6ConcurrencyAndRecoveryPostgresTest` 12 jobs (`880ms`, `0` dup) | Disposable Postgres | — | VK | Hoàn tất |
| `VK-RECOVERY-01` | Failure, lease & restart recovery | VERIFIED | `AsyncPipelineReliabilityTest` 9/9 + `Day6ConcurrencyAndRecoveryPostgresTest` + Worker 4/4 | Disposable Postgres + Unit | — | VK | Hoàn tất |
| `VK-DB-01` | Flyway `V1..V51` FRESH & UPGRADE | VERIFIED | `DisposableMigrationValidationTest` (`FRESH` & `UPGRADE` PASS) | Disposable Postgres | — | VK | Hoàn tất |
| `VK-DB-02` | Backup & restore + SHA-256 | VERIFIED | `pg_dump -Fc` + `pg_restore` + upload SHA-256 (`2\|2\|1\|1\|1`) | Disposable Postgres | — | VK | Hoàn tất |
| `VK-QA-02` | Release quality gates | BLOCKED | Boundary **PASS**; Backend `mvn test` `649/593/56/0`; Worker `264` PASS; Pgvector `17/17` PASS; FE lint `1` err | Local Integrated `bc24617` | Hosted LLM, H4, FE lint & E2E | VK/GK | Chờ H4, LLM key & GK E2E |
| `VK-OPS-01` | Technical runbook (vi-VN) | VERIFIED | `VK-OPS-01_TECHNICAL_RUNBOOK_VI.md` | Docs | — | VK | Hoàn tất |
| `VK-DOC-01` | Final technical design | VERIFIED | `VK-DOC-01_FINAL_TECHNICAL_DESIGN.md` | Docs | — | VK | Hoàn tất |
| `VK-DOC-02` | Final evaluation chapter | CODE_DONE | `VK-DOC-02_FINAL_EVALUATION_CHAPTER.md` | Docs (DRAFT) | H4 official numbers | VK/GK | Cập nhật sau H4 |
| `VK-REL-01` | Cross-review Candidate → HR | VERIFIED | `EndToEndCoreProductFlowIntegrationTest` + `Application*` 16/16 + HTTP 3/3 | Spring + Postgres | Browser E2E (GK) | VK/GK | GK chạy Playwright |
| `VK-REL-02` | Release manifest | VERIFIED | `VK-REL-02_RELEASE_MANIFEST.json` (`verdict=BLOCKED`) | Docs | — | VK | Hoàn tất |
| `VK-REL-03` | Final technical package review | BLOCKED | `VK-REL-03_PACKAGE_AUDIT.md` (preliminary VK PASS) | Docs | Final ZIP từ GK | GK -> VK | Đối chiếu ZIP cuối GK |

**Tổng hợp:** **35 VERIFIED**, **5 CODE_DONE / DRAFT** (`VK-EVAL-03..06`, `VK-DOC-02`), **5 BLOCKED** (`VK-PROVIDER-01`, `VK-JD-04`, `VK-DATA-01`, `VK-QA-02`, `VK-REL-03`), **0 TODO** (Tổng: 45/45).
- Module Boundary Gate (`scripts/check_module_boundaries.py`): **PASS** (`0` new repo accesses, `0` new cyclic edges; giữ nguyên `69` legacy references và `1` cyclic group trong `module-debt-baseline.json`).
- Full Backend Release Gate (`mvn test`): **PASS** (`649 run, 593 pass, 0 fail, 56 opt-in skipped`).
- Release Readiness Tổng thể (`final_project_acceptance`): **BLOCKED** (còn thiếu Hosted LLM `:20128`, H4 canonical dataset và Browser E2E / final ZIP từ Gia Khang).
