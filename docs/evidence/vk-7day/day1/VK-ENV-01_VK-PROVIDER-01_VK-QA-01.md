# Bằng chứng Ngày 1 — VK-ENV-01, VK-PROVIDER-01, VK-QA-01

## 1. VK-ENV-01 — Trạng thái Services & Hạ tầng (`IN_PROGRESS`)
- **PostgreSQL + pgvector:**
  - Container `airecruit-postgres-pgvector` lắng nghe cổng `5432`.
  - Truy vấn thật `SELECT version(), extversion FROM pg_extension WHERE extname='vector';`:
    `PostgreSQL 16.15 (Debian 16.15-1.pgdg12+2)` | `pgvector 0.8.6`.
  - Flyway: V1..V51 thành công (`installed_rank = 51`, `oauth pending registration providers`, `success = t`).
  - Tài khoản active trong DB: `ADMIN` (2), `CANDIDATE` (35), `HR` (13).
- **AI Worker (`uvicorn app.main:app --host 127.0.0.1 --port 8000`):**
  - `GET http://127.0.0.1:8000/internal/ai/health` -> `HTTP 200`:
    `{"status":"DEGRADED","ocr":{"enabled":true,"status":"READY","version":"5.4.0.20240606",...,"missing_languages":[]},"documentExtraction":{"status":"UP","ocrReady":true},"embedding":{"model":"text-embedding-3-small","dimension":1024,"provider":"openai_compatible"},"llm":{"primary":{"provider":"openai_compatible","configured":true,"reachable":false,"model":"ag/gemini-3.8-flash-tiered","model_resolved":false}}}`
  - Ghi chú: `DEGRADED` chỉ do `llm.primary.reachable=false` (proxy nội bộ chưa mở trên máy).
- **Spring Boot Backend (`:8080`):** Chưa bật daemon HTTP liên tục trong phiên Ngày 1; mới kiểm chứng qua unit/integration tests kết nối PostgreSQL thật.

## 2. VK-PROVIDER-01 — Xác thực LLM & Embedding Provider (`BLOCKED` một phần)
- **Embedding Provider (`http://localhost:11434/v1/embeddings`, model `bge-m3:latest`):** **PASS**
  - Output thực tế: `EMBEDDING_OK status=200 model=bge-m3:latest dim=1024 finite=True nonempty=True`
- **Fallback Chat LLM (`http://127.0.0.1:11434/v1/chat/completions`, model `dna5rm/granite4.2:3b-8k`):** **PASS**
  - Output thực tế: `OLLAMA_CHAT_OK: 200 dna5rm/granite4.2:3b-8k '{"ok": true}'`
- **Primary Chat LLM (`LLM_PRIMARY_BASE_URL`, model `ag/gemini-3.8-flash-tiered`):** **BLOCKED**
  - Output thực tế: `CHAT_ERR type=URLError detail=<urlopen error [WinError 10061] No connection could be made because the target machine actively refused it>`

## 3. VK-QA-01 — Baseline Tests (`VERIFIED` kèm lỗi tồn đọng)
1. **Backend (`Set-Location backend; mvn test`):**
   - Exit code: `0` (`BUILD SUCCESS`, `01:40 min`)
   - Kết quả: **`Tests run: 641, Failures: 0, Errors: 0, Skipped: 44`** (`597` PASS).
   - Các test bị skip (`44`): thuộc các suite live/acceptance yêu cầu biến môi trường hoặc dịch vụ bên ngoài (`TaskHttpAcceptanceTest` 23, `InboxIntegrationTest` 9, `OAuthRegistrationHttpTest` 5, `ApplicationAiHttpAcceptanceTest` 3, `RealAiWorkerLiveIntegrationTest` 2, `DisposableMigrationValidationTest` 1, `RealGitHubPipelineLiveIntegrationTest` 1).
2. **AI Worker (`Set-Location ai-worker; .\.venv\Scripts\python.exe -m pytest tests/ -q`):**
   - Exit code: `0` (`111.18s`)
   - Kết quả: **`250 passed, 1 warning`**.
   - Lưu ý khi chạy không lọc thư mục (`python -m pytest` tại `ai-worker/`): Exit code `2` do pytest thu thập `scripts/real_llm_smoke_test.py` và gặp `ImportError: cannot import name 'LLMAPIError' from 'app.services.llm_client'` (test/script debt).
3. **Module Boundaries (`ai-worker\.venv\Scripts\python.exe scripts/check_module_boundaries.py`):**
   - Exit code: `1` (`Boundary regression check: FAIL`)
   - Chi tiết: `Existing cross-module repository references: 76; cyclic groups: 1`, thêm `7` `NEW REPOSITORY ACCESS` (`ai -> github`, `application -> matching`, `matching -> application`, `seed -> company/job/user`) và `3` `NEW CYCLIC EDGE` (`application -> worker`, `job -> product`, `worker -> application`).
