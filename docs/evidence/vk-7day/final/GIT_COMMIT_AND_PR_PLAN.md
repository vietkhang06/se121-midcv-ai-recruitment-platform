# Kế hoạch Gom Commit, Staging Lists & Pull Request (Việt Khang)

- **Nhánh hiện tại:** `feat/midcv-hr-demo-ai-rescore-admin-ui`
- **Base Commit:** `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`
- **Quy tắc an toàn:** Không tự ý `git commit`, `git push` hay `git merge`. Toàn bộ `frontend/**`, `docs/audit/**`, `docs/reference/**`, file `.patch` rời và file ZIP gốc không nằm trong commit của Việt Khang.

## 1. Phân tách Ownership trên Working Tree
- **Thuộc phạm vi Việt Khang (đưa vào 4 commit bên dưới):**
  - `backend/src/main/java/**`, `backend/src/test/java/**`, `backend/src/test/resources/application.properties`
  - `ai-worker/**` (trừ `.env`)
  - `docs/evidence/vk-7day/**`
- **Thuộc phạm vi Gia Khang / Ngoài phạm vi PR này (giữ nguyên local, KHÔNG stage):**
  - `frontend/docs/`, `frontend/eslint-report.json`, và mọi thay đổi `frontend/**`
  - `MIDCV_OVERWRITE_MANIFEST.tsv`, `ai-recruitment-platform.zip`, `*.patch` ở root, `git`, `notepad`, `scripts/Retry-MidcvDemoMatch.sql`, `scripts/Test-MidcvEmbedding.py`, `docs/audit/**`, `docs/reference/**`

---

## 2. Bốn (4) Nhóm Commit & Lệnh Staging Chính xác

### Commit 1: `fix(architecture): resolve 7 cross-module repository accesses and 3 cyclic edges`
```powershell
git add `
  backend/src/main/java/com/platform/recruitment/common/BackgroundJobQueuePort.java `
  backend/src/main/java/com/platform/recruitment/common/PipelineApplicationDispatcher.java `
  backend/src/main/java/com/platform/recruitment/job/PublishedJobHook.java `
  backend/src/main/java/com/platform/recruitment/github/GitHubProfileLookup.java `
  backend/src/main/java/com/platform/recruitment/application/ApplicationSnapshotLookup.java `
  backend/src/main/java/com/platform/recruitment/user/UserSeedGateway.java `
  backend/src/main/java/com/platform/recruitment/company/CompanySeedGateway.java `
  backend/src/main/java/com/platform/recruitment/job/JobSeedGateway.java `
  backend/src/main/java/com/platform/recruitment/worker/JobQueue.java `
  backend/src/main/java/com/platform/recruitment/worker/PipelineWorker.java `
  backend/src/main/java/com/platform/recruitment/application/ApplicationAiDispatch.java `
  backend/src/main/java/com/platform/recruitment/application/ApplicationService.java `
  backend/src/main/java/com/platform/recruitment/job/JobService.java `
  backend/src/main/java/com/platform/recruitment/product/HrDemoAiService.java `
  backend/src/main/java/com/platform/recruitment/ai/AiProcessingController.java `
  backend/src/main/java/com/platform/recruitment/matching/JobMatchingPolicyService.java `
  backend/src/main/java/com/platform/recruitment/matching/MatchingEngineService.java `
  backend/src/main/java/com/platform/recruitment/seed/DemoRecruitmentSeedRunner.java
```

### Commit 2: `fix(backend): stabilize CV quota tests, rescore eligibility, and disposable Postgres suites`
```powershell
git add `
  backend/src/main/java/com/platform/recruitment/cv/CVService.java `
  backend/src/main/java/com/platform/recruitment/matching/CandidateRankingService.java `
  backend/src/main/java/com/platform/recruitment/matching/MatchResultRepository.java `
  backend/src/test/resources/application.properties `
  backend/src/test/java/com/platform/recruitment/ApplicationAiLifecycleTest.java `
  backend/src/test/java/com/platform/recruitment/CandidateCvConfirmationIntegrationTest.java `
  backend/src/test/java/com/platform/recruitment/CandidateCvUploadQuotaIntegrationTest.java `
  backend/src/test/java/com/platform/recruitment/CandidateRankingTest.java `
  backend/src/test/java/com/platform/recruitment/DisposableMigrationValidationTest.java `
  backend/src/test/java/com/platform/recruitment/GitHubProcessingSchemaDatabaseIntegrationTest.java `
  backend/src/test/java/com/platform/recruitment/RealGitHubPipelineLiveIntegrationTest.java `
  backend/src/test/java/com/platform/recruitment/cv/CVProcessingSseTest.java `
  backend/src/test/java/com/platform/recruitment/application/RescorePostgresIntegrationTest.java `
  backend/src/test/java/com/platform/recruitment/embedding/PgvectorLiveDisposablePostgresTest.java `
  backend/src/test/java/com/platform/recruitment/matching/MatchingDeterministicRepeatabilityTest.java `
  backend/src/test/java/com/platform/recruitment/Day6ConcurrencyAndRecoveryPostgresTest.java
```

### Commit 3: `feat(ai-worker): fix JD grounding/priority/experience and add real evaluator adapter`
```powershell
git add `
  ai-worker/pytest.ini `
  ai-worker/app/schemas/jd.py `
  ai-worker/app/services/jd_parser.py `
  ai-worker/app/evaluation/real_evaluator_adapter.py `
  ai-worker/app/evaluation/eval_runner.py `
  ai-worker/tests/test_jd_grounding_mid03.py `
  ai-worker/tests/test_real_evaluator_adapter.py `
  ai-worker/tests/test_taxonomy_50_cross_industry.py
```

### Commit 4: `docs(evidence): add SE121 7-day technical design, evaluation draft, runbook, and handoffs`
```powershell
git add docs/evidence/vk-7day/
```

---

## 3. Bản nháp Pull Request (Tiếng Việt)
- **Tiêu đề PR:** `fix(midcv): hoàn thiện ổn định Backend/AI Worker, xử lý ranh giới module và sửa triệt để lỗi flaky CV quota`
- **Mô tả PR:**
  - **Phạm vi:** Backend (`backend/**`), AI Worker (`ai-worker/**`) và bộ tài liệu/bằng chứng 7 ngày (`docs/evidence/vk-7day/**`) thuộc phần việc của Đoàn Việt Khang. Không chạm mã nguồn Frontend của Gia Khang.
  - **Thay đổi kiến trúc:** Gỡ hoàn toàn 7 `cross-module repository accesses` mới và 3 `cyclic edges` (`application <-> worker`, `job -> product`) bằng dependency inversion (`PublishedJobHook`, `BackgroundJobQueuePort`, `PipelineApplicationDispatcher`, `GitHubProfileLookup`, `ApplicationSnapshotLookup`, `*SeedGateway`), giữ nguyên `module-debt-baseline.json` (`69` tham chiếu legacy).
  - **Sửa lỗi Backend & AI Worker:**
    - Khắc phục root cause lỗi `CandidateCvUploadQuotaIntegrationTest.testAdminCanUpdatePlanToPro_ElevatesQuotaTo5` bằng `backend/src/test/resources/application.properties` (`app.worker-enabled=false`) và giữ opt-in worker cho `RealGitHubPipelineLiveIntegrationTest`.
    - Chuẩn hóa JD grounding/priority/experience (`jd_parser.py`), bảo vệ provenance CV (`CVService`), cập nhật `DisposableMigrationValidationTest` lên `V51`, và loại bỏ mô phỏng 60/40 trong `eval_runner.py` sang `real_evaluator_adapter.py`.
  - **Bằng chứng kiểm thử:**
    - `ai-worker\.venv\Scripts\python.exe scripts/check_module_boundaries.py`: **PASS** (exit `0`).
    - `cd backend; mvn test`: **649 run, 593 pass, 0 failures, 0 errors, 56 opt-in skipped** (`BUILD SUCCESS`).
    - Chạy lặp 3/3 vòng liên tiếp bộ quota + RBAC (`40/40 PASS` mỗi vòng).
    - `cd ai-worker; .\.venv\Scripts\python.exe -m pytest -q`: **262 passed, 0 failed** (exit `0`).
    - Disposable PostgreSQL 16.15 + pgvector 0.8.6 (`bge-m3:latest` 1024d): `ApplicationAiHttpAcceptanceTest` (`3/3 PASS`), `PgvectorLiveDisposablePostgresTest` (`1/1 PASS`), `DisposableMigrationValidationTest` (`FRESH` & `UPGRADE` PASS), `Day6ConcurrencyAndRecoveryPostgresTest` (`12` concurrent jobs + lease recovery PASS), `VK-DB-02` backup/restore PASS.
  - **Giới hạn còn tồn tại (Blocked bên ngoài):**
    - Hosted LLM gateway `http://localhost:20128/v1` chưa khả dụng/thiếu API key (`VK-PROVIDER-01`, live `VK-JD-04`).
    - Chưa có raw H4 dataset từ Gia Khang (`VK-DATA-01`) nên số liệu đánh giá chính thức đang ở trạng thái `DRAFT`.
    - Chưa có Browser E2E & ZIP nghiệm thu cuối từ Gia Khang (`VK-REL-03`).
- **Reviewer Checklist:**
  - [ ] Xác nhận không có file `frontend/**` hay `.env` trong commit.
  - [ ] Xác nhận `scripts/check_module_boundaries.py` PASS không sửa baseline.
  - [ ] Xác nhận `mvn test` đạt `0` failures, `0` errors và `pytest -q` đạt `262 passed`.
  - [ ] Xác nhận các cổng `VK-PROVIDER-01`, `VK-DATA-01`, `VK-REL-03` được giữ nguyên trạng thái `BLOCKED` trung thực.

---

## 4. Nhánh Tích hợp Persistent (`integrate/vk-midcv-final-acceptance`) & Hồ sơ Draft PR
- **Target branch đề xuất:** `master`
- **Source branch tích hợp:** `integrate/vk-midcv-final-acceptance` @ `bc24617fbef741ba7cd5312c6edc753606765af6` (đã hợp nhất `origin/master` `aea0de3` + sửa trùng `ApplicationAiDispatch.requestRescore`).
- **Lưu ý lịch sử commit:** Nhánh `integrate/vk-midcv-final-acceptance` đã ghi nhận sẵn toàn bộ thay đổi tích hợp trong lịch sử commit của nhánh; **không** chạy lại 4 lệnh `git commit` của mục 2 lên nhánh này (mục 2 chỉ áp dụng nếu dựng commit lại từ working tree gốc `dbcf6f7`).
- **Merge Readiness Verdict:** **Draft PR READY cho technical review** (toàn bộ Backend, AI Worker, Pgvector & Module Boundaries đã PASS trên `bc24617`); **Final Project Acceptance: BLOCKED** (chờ Hosted LLM `:20128`, raw H4 dataset, ESLint fix & Browser E2E từ Gia Khang).
- **Task IDs hợp lệ liên quan (trích từ danh mục 45 task gốc):**
  - *Đã nghiệm thu (`35 VERIFIED`):* `VK-BASE-01`, `VK-ENV-01`, `VK-QA-01`, `VK-APPLY-01..04`, `VK-JD-01..03`, `VK-CV-01..02`, `VK-VECTOR-01`, `VK-MATCH-01..03`, `VK-EVAL-01..02`, `VK-GITHUB-01..03`, `VK-TAX-01`, `VK-HR-01`, `VK-GAP-01`, `VK-SEC-01..02`, `VK-PERF-01..02`, `VK-RECOVERY-01`, `VK-DB-01..02`, `VK-OPS-01`, `VK-DOC-01`, `VK-REL-01`, `VK-REL-02`.
  - *Chờ dữ liệu/ngoại vi (`5 CODE_DONE/DRAFT`, `5 BLOCKED`):* `VK-EVAL-03..06`, `VK-DOC-02` (`DRAFT`), `VK-PROVIDER-01`, `VK-JD-04`, `VK-DATA-01`, `VK-QA-02`, `VK-REL-03` (`BLOCKED`).
- **Trạng thái kiểm thử trên nhánh tích hợp (`bc24617`):**
  - `check_module_boundaries.py`: **PASS** (`0` vi phạm mới; tách biệt với nợ lịch sử được chấp nhận: `69` legacy repository refs, `1` legacy cyclic group trong `module-debt-baseline.json`).
  - `ai-worker` (`pytest -q`): **264 passed, 1 warning**.
  - `backend` full `mvn test`: **649 run, 593 passed, 0 failures, 0 errors, 56 opt-in skipped** (`BUILD SUCCESS`, `01:36 min`).
  - Disposable PostgreSQL 16 + Pgvector (`bge-m3:latest` 1024d): **17 / 17 PASS** (`ApplicationAiHttpAcceptanceTest` `3/3`, `DisposableMigrationValidationTest` `FRESH` `1/1` & `UPGRADE` `1/1`, `RescorePostgresIntegrationTest` `4/4`, `Day6ConcurrencyAndRecoveryPostgresTest` `2/2`, `PgvectorLiveDisposablePostgresTest` `1/1`, `GitHubProcessingSchemaDatabaseIntegrationTest` `5/5`).
  - `frontend` (`origin/master` `aea0de3`): `npm run typecheck` **PASS**, `npm run build` **PASS** (`52` routes), `npm run lint` **FAIL** (`1 error` tại `src/app/recruiter/profile/page.tsx:33`, `54 warnings` — bàn giao Gia Khang theo `H7_GIA_KHANG_FRONTEND_FIX_SPEC.md`).
  - Browser E2E: `NOT_RUN` (thuộc sở hữu Gia Khang). Hosted LLM `:20128` & H4 Official Evaluation: `BLOCKED`.
- **Quyền kiểm soát trước khi merge:** Không tự động `git commit`, `git push`, mở PR hay `git merge` khi chưa có xác nhận của người dùng.
