# VK-DB-01 & VK-DB-02 — Flyway Migration & Backup/Restore Evidence

- **Ngày thực thi:** 2026-12-09 (Asia/Ho_Chi_Minh)
- **PostgreSQL / Pgvector:** PostgreSQL 16.15, `vector 0.8.6`, `uuid-ossp 1.1`

## 1. `VK-DB-01` — Flyway Migration (`V1..V51`)
Đã cập nhật `DisposableMigrationValidationTest` (`assertCurrentVersion(dataSource, "51")`) và chạy kiểm chứng cả 2 kịch bản trên DB tạm cô lập (đã drop sau kiểm thử):
- **Scenario A (`FRESH` — DB rỗng hoàn toàn):**
  - Database: `midcv_mig_fresh_1c07b0db`
  - Áp dụng từ đầu 51 migrations tới `v51` (`oauth pending registration providers`, checksum `1237157099`, `success=t`), Hibernate `ddl-auto=validate` **PASS** (`Tests run: 1, Failures: 0, Errors: 0`).
- **Scenario B (`UPGRADE` — DB có dữ liệu trước V21):**
  - Database: `midcv_mig_upgrade_599e0838`
  - Migrate tới `v20`, chèn dữ liệu `users`, `candidate_profiles`, `cvs`, `cv_versions`, chạy tiếp 31 migrations lên `v51`, Hibernate `validate` **PASS** và dữ liệu legacy bảo toàn nguyên vẹn (`Tests run: 1, Failures: 0, Errors: 0`).

## 2. `VK-DB-02` — Backup & Restore trên Disposable PostgreSQL
- Cơ chế kiểm tra: `pg_dump -Fc` + nén `uploads` `.tar.gz` + `pg_restore --exit-on-error --no-owner --no-acl` sang DB mới hoàn toàn (`midcv_recovery_1099cecd`).
- **Kết quả xác minh sau restore:**
  - Dump size: `229,129` bytes
  - Upload SHA-256 khớp 100%: `90f7223410e78a1c9ac4d6162e5227086b85b54c4b7e2a5f0f8a742bf518eaf5`
  - Record counts & FK joins (`users | document_versions | cv_versions JOIN cvs | application_cv_snapshots JOIN applications | match_results PGVECTOR_READY`): **`2|2|1|1|1`** (khớp chính xác nguồn).
  - Đã xóa sạch DB tạm sau kiểm chứng.
