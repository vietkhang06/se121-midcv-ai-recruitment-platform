# VK-DOC-01 — Thiết kế Kỹ thuật Tổng thể MidCV (Final Technical Design)

- **Phiên bản:** Ngày 7 (`2026-12-09`)
- **Git Revision:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`

---

## A. Kiến trúc Hệ thống Thực tế
Hệ thống MidCV gồm **3 thành phần triển khai chính** (Spring Boot là một **modular backend**, không phải hệ thống microservices rời từng domain; riêng AI Worker tách thành một dịch vụ Python độc lập):
1. **Frontend Web (`frontend/`):** Next.js `16.3.3`, React `19.2.8`, TypeScript `^5`, Tailwind CSS `^4`, Playwright `^1.50.0` (kiểm thử E2E).
2. **Modular Backend (`backend/`):** Java `21`, Spring Boot `3.3.2` (`web`, `data-jpa`, `security`, `validation`, `mail`), JJWT `0.12.6`, Flyway Core + `flyway-database-postgresql`. Chứa `auth`, `candidate`, `cv`, `job`, `application`, `matching`, `github`, `company`, `admin`, `product`, `worker` (`PipelineWorker` + `JobQueue` dùng PostgreSQL queue).
3. **AI Worker (`ai-worker/`):** Python `3.11+`, FastAPI `>=0.111.0`, Uvicorn `>=0.30.0`, Pydantic `>=2.7.0`, HTTPX `>=0.27.0`, trích xuất tài liệu (`pypdf`, `python-docx`, `pdfplumber`, `pypdfium2`, `pytesseract` `vie+eng`), chuẩn hóa kỹ năng, phân tích GitHub công khai, đánh giá skill gap & adapter evaluation. Triển khai trong mạng nội bộ Docker (`midcv`), không mở port public trong `docker-compose.production.yml`.
4. **Cơ sở dữ liệu & Vector:** PostgreSQL `16.15` với extension `pgvector 0.8.6` (`vector(1024)`), `uuid-ossp 1.1`. Embedding xác minh thực tế qua `bge-m3:latest` (1024 chiều); Hosted LLM gateway cấu hình tại `:20128` (`ag/gemini-3.8-flash-tiered`, hiện `BLOCKED` do `HTTP 401`).

---

## B. Cơ sở dữ liệu & Flyway (`V1..V51`)
Phiên bản Flyway mới nhất trên repository là **`V51__oauth_pending_registration_providers.sql`** (51 migrations: `V1..V51`). Các bảng cốt lõi:
- Người dùng & Vai trò (`users`), Hồ sơ ứng viên (`candidate_profiles`), Doanh nghiệp (`companies`), Hồ sơ HR (`recruiter_profiles`).
- Tài liệu gốc (`documents`), Phiên bản tài liệu & Vector 1024 chiều (`document_versions`: `state`, `embedding vector(1024)`, `embedding_model`, `embedding_dimension`, `embedding_source_sha`, `source_sha`), Nguồn trang ảnh CV (`cv_source_page_sets`, `cv_version_source_pages`).
- Hồ sơ CV (`cvs`), Phiên bản CV (`cv_versions`: `DRAFT` / `CONFIRMED`).
- Tin tuyển dụng (`jobs`), Yêu cầu kỹ năng (`job_requirements`), Chính sách đối sánh (`job_matching_policies`).
- Đơn ứng tuyển (`applications`: `applied_cv_id`, `applied_cv_version_id`, `applied_jd_version_id`, `ai_analysis_consent`, `ai_scoring_eligible_snapshot`), Bản chụp CV bất biến khi nộp (`application_cv_snapshots` có trigger `trg_application_snapshot_immutable`).
- Kết quả đối sánh (`match_results`: `PGVECTOR_READY` / `FALLBACK_USED` / `PENDING_VECTOR`, `semantic_method`, `core_score`, `github_score`, `overall_score`, `policy_version`), Yếu tố & Minh chứng (`match_factors`, `evidences`), Lịch sử đối sánh (`application_match_history`), Hàng đợi tác vụ (`processing_jobs` với partial unique index `one_active_job(kind, entity_id) WHERE state IN ('QUEUED','RUNNING')`).

---

## C. Hai Thuật toán Chấm điểm Tách biệt trong Mã nguồn

### 1. Chấm điểm Đơn ứng tuyển (`MatchingEngineService`)
- **Thành phần `S_core`:** Tổng có trọng số tái chuẩn hóa theo các yếu tố `applicable`:
  $$S_{\text{core}} = \text{clamp}_{[0,100]}\big(\text{effReq}\cdot s_{\text{req}} + \text{effPref}\cdot s_{\text{pref}} + \text{effExp}\cdot s_{\text{exp}} + \text{effEdu}\cdot s_{\text{edu}} + \text{effProj}\cdot s_{\text{proj}} + \text{effSem}\cdot s_{\text{sem}}\big)$$
  Trong đó điểm kỹ năng sơ bộ $s_{\text{skill}} = 0.80 \cdot s_{\text{req}} + 0.20 \cdot s_{\text{pref}}$.
- **Semantic (`PgvectorCosineSimilarity`):**
  $$\text{semanticScore} = \max\big(0, \min(100, (1 - (\text{cv.embedding} \Leftrightarrow \text{jd.embedding})) \times 100)\big)$$
  Chỉ hợp lệ (`PGVECTOR_READY`, `PGVECTOR_COSINE_SIMILARITY`) khi cả CV và JD có `state='READY'`, `embedding_dimension=1024`, cùng `embedding_model`, `embedding_source_sha IS NOT NULL`, và `jd.embedding_source_sha = jd.source_sha`. Nếu thiếu vector, fallback sang `TF_CONCEPT_COSINE_SIMILARITY` (`PENDING_VECTOR` / `FALLBACK_USED`).
- **GitHub & Điểm tổng (`S_overall`):** Chỉ kích hoạt khi `policy.isGithubActive = true`, $0 < \text{cfgGithub} \le 0.15$, $|\text{cfgCore} + \text{cfgGithub} - 1| \le 0.005$, JD thuộc `IND_TECH` (không phải vị trí non-coding) và `ownershipVerified = true`:
  $$S_{\text{overall}} = \text{cfgCore} \cdot S_{\text{core}} + \text{cfgGithub} \cdot S_{\text{github}}$$
  Nếu không đủ điều kiện GitHub: `effCoreWeight = 1.00`, `effGithubWeight = 0`, $S_{\text{overall}} = S_{\text{core}}$ (không phạt).

### 2. Sàng lọc Trực tiếp cho HR (`Scoring.java` — `midcv-score-v1`)
- Trọng số tiêu chí: `required_skills` (`30`), `preferred_skills` (`10`), `experience` (`15`), `education` (`10`), `projects` (`10`), `other_requirements` (`5`), `semantic` (`20`).
- $\text{base} = \frac{\sum w_i s_i}{\sum_{s_i \ne \text{null}} w_i}$, $\text{bonus} = \min(5, 5 \times \text{github\_fraction})$, $\text{score} = \min(100, \text{base} + \text{bonus})$, $\text{coverage} = 100 \times \frac{\text{actualWeight}}{\text{totalWeight}}$.

---

## D. Bảng Truy vết Tài liệu → Mã nguồn → Kiểm thử

| Hạng mục | File / Lớp nguồn chính | Kiểm thử / Bằng chứng | Revision |
|---|---|---|---|
| Auth & Session | `AuthController.java`, `AuthService.java`, `JwtAuthenticationFilter.java` | `AuthServiceTest`, `AuthTokenLifecycleTest`, `BrowserRefreshHttpContractTest` (`32/32` PASS) | `dbcf6f7` |
| CV & Versioning | `CVController.java`, `CVService.java`, `CVImageSetService.java` | Batch `*Cv*,*CV*,*Jd*` (`104/104 x 2` PASS), `CandidateCvConfirmationIntegrationTest` (`9/9` PASS) | `dbcf6f7` |
| Application & Snapshot | `ApplicationService.java`, `ApplicationAiDispatch.java` | `ApplicationDuplicateProtectionTest` (`12/12`), `ApplicationSnapshotImmutableTest`, `RescorePostgresIntegrationTest` (`4/4`) | `dbcf6f7` |
| Embedding & Pgvector | `PgvectorCosineSimilarity.java`, `MatchingEngineService.java` | `PgvectorLiveDisposablePostgresTest` (`1/1`), `ApplicationAiHttpAcceptanceTest` (`3/3` PASS) | `dbcf6f7` |
| GitHub Evidence | `ApplicationGithubEvidenceService.java`, `GitHubScoringService.java` | 6 suite GitHub (`35/35` PASS) + `GitHubProcessingSchemaDatabaseIntegrationTest` (`5/5` PASS) | `dbcf6f7` |
| Ranking & HR Decision | `CandidateRankingService.java`, `MatchResultRepository.java` | `CandidateRankingAndRecruiterDecisionIntegrationTest` (`7/7`), `CompanyVerification*` (`17/17`) | `dbcf6f7` |
| Queue & Recovery | `JobQueue.java`, `PipelineWorker.java` | `Day6ConcurrencyAndRecoveryPostgresTest` (`12/12` concurrent + lease recovery), `AsyncPipelineReliabilityTest` (`9/9`) | `dbcf6f7` |
| Flyway & Backup | `V1..V51`, `scripts/midcv_backup.py` | `DisposableMigrationValidationTest` (`FRESH` & `UPGRADE` PASS), `VK-DB-02` restore SHA-256 PASS | `dbcf6f7` |
