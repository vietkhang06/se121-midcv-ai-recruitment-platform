# H7 — Bàn giao Tổng thể Cuối chu kỳ 7 ngày (Cho Gia Khang)

- **Người bàn giao:** Đoàn Việt Khang
- **Ngày bàn giao:** 2026-12-11 (Asia/Ho_Chi_Minh)
- **Git Revision gốc:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`
- **Git Revision tích hợp (PR candidate):** `integrate/vk-midcv-final-acceptance` @ `bc24617fbef741ba7cd5312c6edc753606765af6` (đã hợp nhất `origin/master` `aea0de3`)

## 1. Tài liệu Kỹ thuật Bàn giao để Ghép Báo cáo Đồ án
1. **Thiết kế Kỹ thuật & ERD & Công thức chấm điểm & Truy vết:** [VK-DOC-01_FINAL_TECHNICAL_DESIGN.md](./VK-DOC-01_FINAL_TECHNICAL_DESIGN.md)
2. **Chương Đánh giá Kỹ thuật (DRAFT chờ H4):** [VK-DOC-02_FINAL_EVALUATION_CHAPTER.md](./VK-DOC-02_FINAL_EVALUATION_CHAPTER.md)
3. **Sổ tay Vận hành Tiếng Việt:** [VK-OPS-01_TECHNICAL_RUNBOOK_VI.md](../day6/VK-OPS-01_TECHNICAL_RUNBOOK_VI.md)
4. **Release Candidate Manifest:** [VK-REL-02_RELEASE_MANIFEST.json](./VK-REL-02_RELEASE_MANIFEST.json)
5. **Đặc tả sửa 1 lỗi ESLint Frontend & Checklist nghiệm thu cho Gia Khang:** [H7_GIA_KHANG_FRONTEND_FIX_SPEC.md](../final/H7_GIA_KHANG_FRONTEND_FIX_SPEC.md)

## 2. Điều kiện để Đạt Nghiệm thu Toàn hệ thống (`RELEASE_READY`)
1. Cung cấp API key hợp lệ và bật hosted LLM gateway `http://localhost:20128/v1` (hiện đang `WinError 10061`) để mở khóa `VK-PROVIDER-01` & `VK-JD-04`.
2. Gia Khang gửi raw unlabeled samples + annotation guide (`H4` / `VK-DATA-01`) để Việt Khang gán `labels_vk.json`, đối soát và chạy số liệu `VK-EVAL-03..06` chính thức.
3. Module Boundary Gate (`scripts/check_module_boundaries.py`) đã **PASS** trên `bc24617` (`0` vi phạm mới; giữ nguyên `69` historical repository references và `1` historical cyclic group trong `module-debt-baseline.json`).
4. Gia Khang xử lý `1` lỗi ESLint tại `frontend/src/app/recruiter/profile/page.tsx:33` theo đặc tả, chạy Playwright E2E trên revision cuối cùng (`NOT_RUN`), và xuất gói nghiệm thu cuối để đóng `VK-REL-03` & `VK-QA-02`.
