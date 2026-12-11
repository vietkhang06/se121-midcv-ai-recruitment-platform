# VK-OPS-01 — Sổ tay Vận hành Kỹ thuật MidCV (Technical Runbook)

- **Phiên bản:** Ngày 6 (`2026-12-09`)
- **Revision áp dụng:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`

---

## 1. Điều kiện tiên quyết & Cấu trúc thư mục
- **Công cụ:** Java 21, Maven 3.9+, Python 3.11+ (`.venv` trong `ai-worker/`), Node.js 20+, Docker Desktop (PostgreSQL 16 + `pgvector`), Tesseract OCR (`vie+eng`) và Ollama (`bge-m3:latest`) cho embedding local.
- **Cấu trúc chính:**
  - `backend/` — Spring Boot 3.3.2 API + `PipelineWorker` + Flyway (`src/main/resources/db/migration/V1..V51`).
  - `ai-worker/` — FastAPI AI Worker (trích xuất PDF/DOCX/OCR, LLM structuring, chuẩn hóa kỹ năng, GitHub analyzer, skill gap).
  - `frontend/` — Next.js App Router UI.
  - `scripts/` — Script vận hành, migration, backup (`midcv_backup.py`), kiểm tra ranh giới (`check_module_boundaries.py`).

## 2. Biến môi trường cần cấu hình (tên biến — không lưu giá trị bí mật)
- **PostgreSQL:** `POSTGRES_PORT`, `DATABASE_URL`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` (hoặc `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`).
- **Hosted LLM:** `LLM_PRIMARY_ENABLED`, `LLM_PRIMARY_BASE_URL` (vd: `http://localhost:20128/v1`), `LLM_PRIMARY_API_KEY`, `LLM_PRIMARY_MODEL` (`ag/gemini-3.8-flash-tiered`).
- **Embedding (1024 chiều):** `EMBEDDING_BASE_URL` (`http://localhost:11434/v1`), `EMBEDDING_MODEL` (`bge-m3:latest`), `EMBEDDING_API_KEY`.
- **Bảo mật & Upload:** `JWT_SECRET`, `APP_UPLOAD_DIR`, `APP_AI_WORKER_URL`, `OCR_ENABLED`, `OCR_LANGUAGES`.

## 3. Khởi động dịch vụ & Kiểm tra sức khỏe (Health Checks)
- **PostgreSQL + Pgvector:**
  ```powershell
  docker ps --filter "name=airecruit-postgres-pgvector"
  docker exec airecruit-postgres-pgvector psql -U postgres -d midcv_disposable_test -c "SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','uuid-ossp');"
  ```
- **AI Worker (`ai-worker`):**
  ```powershell
  cd ai-worker
  .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
  ```
  Kiểm tra sức khỏe: `GET http://127.0.0.1:8000/internal/ai/health` và `GET http://127.0.0.1:8000/internal/ai/runtime-config`.
- **Spring Boot Backend:**
  ```powershell
  cd backend
  mvn spring-boot:run
  ```
  Kiểm tra sức khỏe: `GET http://127.0.0.1:8080/actuator/health` (kỳ vọng `200 UP`).

## 4. Kiểm tra Hosted LLM & Embedding (không lộ credential)
- **Embedding (1024 chiều):**
  ```powershell
  ai-worker\.venv\Scripts\python.exe scripts\Test-MidcvEmbedding.py
  ```
- **Xử lý lỗi `HTTP 401 invalid_api_key` tại Hosted LLM Gateway (`:20128`):**
  1. Kiểm tra `GET http://localhost:20128/v1/models` trả `200` (gateway sống).
  2. Kiểm tra `ai-worker/.env` xem `LLM_PRIMARY_API_KEY` / `OPENAI_API_KEY` đã được điền key hợp lệ chưa (lưu ý không in giá trị key ra terminal/log).
  3. Chạy `python scripts/check_primary_llm.py` hoặc probe `/v1/chat/completions` với `max_tokens=5`; chỉ chấp nhận khi HTTP status là `200` (không thay bằng Ollama fallback cho nghiệm thu hosted LLM).

## 5. Flyway Migration, Backup & Restore
- **Kiểm tra migration sạch & nâng cấp (disposable DB):**
  ```powershell
  # Set DATABASE_URL, DATABASE_USERNAME, DATABASE_PASSWORD trỏ tới DB tạm và MIDCV_MIGRATION_TEST_MODE=FRESH hoặc UPGRADE
  cd backend
  mvn "-Dtest=DisposableMigrationValidationTest" test
  ```
- **Backup & Restore an toàn (`scripts/midcv_backup.py`):**
  ```powershell
  python scripts/midcv_backup.py backup --output-dir backups
  python scripts/midcv_backup.py verify --backup-dir backups/<timestamp>
  python scripts/midcv_backup.py restore --backup-dir backups/<timestamp> --target-db midcv_recovery_<tag> --target-uploads-volume midcv_recovery_<tag>_uploads
  ```
  *(Không bao giờ restore đè lên database dev/demo/production chính; luôn kiểm tra SHA-256 uploads và count các bảng `users`, `document_versions`, `application_cv_snapshots`, `match_results`.)*

## 6. Chạy bộ kiểm thử & Dọn dẹp
- **AI Worker (`pytest`):** `cd ai-worker; .\.venv\Scripts\python.exe -m pytest -q`
- **Backend Security/Matching/GitHub/HR:** `cd backend; mvn "-Dtest=..." test`
- **Module Boundary Gate:** `ai-worker\.venv\Scripts\python.exe scripts/check_module_boundaries.py`
- **Restart Worker & Xử lý lease hết hạn:** `JobQueue.claim()` tự động thu hồi tác vụ `MATCH`/`EMBED` bị kẹt `RUNNING` quá `lease_until` (`attempts < 3`, exponential backoff `5s * 2^(attempts-1)`) và fail-closed sau 3 lần thử (`WORKER_LEASE_EXPIRED`).
- **Dọn dẹp DB tạm:** `docker exec airecruit-postgres-pgvector dropdb -U postgres --if-exists <temp_db_name>`.
