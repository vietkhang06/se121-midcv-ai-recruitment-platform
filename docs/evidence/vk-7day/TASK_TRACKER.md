# SE121 — MidCV 7-Day Execution Tracker (Việt Khang)

- **Cập nhật lần cuối:** 2026-12-11T06:50:00+07:00 (Asia/Ho_Chi_Minh)
- **Repository:** `C:\Users\Khang\OneDrive\Desktop\SE121\ai-recruitment-platform`
- **Nhánh làm việc gốc:** `feat/midcv-hr-demo-ai-rescore-admin-ui` @ `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`
- **Nhánh tích hợp persistent (PR candidate):** `integrate/vk-midcv-final-acceptance` @ `bc24617fbef741ba7cd5312c6edc753606765af6` (so với `origin/master` `aea0de3`)

## Tiến độ Handoff (H0–H7)

| Mốc | Mục tiêu | Trạng thái | Tài liệu |
|---|---|---|---|
| **H0** | Hợp đồng API ban đầu, status, lỗi & revision | **READY** | [H0_API_HANDOFF.md](./day1/H0_API_HANDOFF.md) |
| **H1** | Hợp đồng CV update/confirm/version | **READY** | [H1_CV_HANDOFF.md](./day2/H1_CV_HANDOFF.md) |
| **H2** | Application submit/rescore, eligibility & snapshot | **READY (Unit + Disposable Postgres verified)** | [VK-APPLY-01_VK-APPLY-02_H2_RESCORE.md](./day1/VK-APPLY-01_VK-APPLY-02_H2_RESCORE.md) |
| **H3** | Ranking DTO, scoring contract & result states | **READY** | [H3_RANKING_HANDOFF.md](./day3/H3_RANKING_HANDOFF.md) |
| **H4** | Nhãn độc lập & đối soát canonical dataset | **BLOCKED** (Thiếu raw labeling samples & annotation guide từ Gia Khang) | [H4_AND_H6_HANDOFF.md](./day5/H4_AND_H6_HANDOFF.md) |
| **H5** | Auth/HR/GitHub/Gap contracts & output thật | **READY** | [H5_DAY4_HANDOFF.md](./day4/H5_DAY4_HANDOFF.md) |
| **H6** | Release candidate tích hợp & môi trường test | **BLOCKED (NOT_READY)** | [H6_H7_DAY6_HANDOFF.md](./day6/H6_H7_DAY6_HANDOFF.md) |
| **H7** | Technical runbook, tài liệu nguồn & release review | **READY (Technical inputs delivered; final acceptance BLOCKED on H4/LLM/GK E2E)** | [H7_FINAL_HANDOFF_GIA_KHANG.md](./day7/H7_FINAL_HANDOFF_GIA_KHANG.md) |

## Tổng hợp trạng thái 45 Task (VK-*)
- **VERIFIED:** 35 (`VK-BASE-01`, `VK-ENV-01`, `VK-QA-01`, `VK-APPLY-01..04`, `VK-JD-01..03`, `VK-CV-01..02`, `VK-VECTOR-01`, `VK-MATCH-01..03`, `VK-EVAL-01..02`, `VK-GITHUB-01..03`, `VK-TAX-01`, `VK-HR-01`, `VK-GAP-01`, `VK-SEC-01..02`, `VK-PERF-01..02`, `VK-RECOVERY-01`, `VK-DB-01..02`, `VK-OPS-01`, `VK-DOC-01`, `VK-REL-01`, `VK-REL-02`)
- **CODE_DONE / DRAFT (chờ H4):** 5 (`VK-EVAL-03`, `VK-EVAL-04`, `VK-EVAL-05`, `VK-EVAL-06`, `VK-DOC-02`)
- **BLOCKED:** 5 (`VK-PROVIDER-01`, `VK-JD-04`, `VK-DATA-01`, `VK-QA-02`, `VK-REL-03`)
- **TODO:** 0
*(Tổng: 35 + 5 + 5 + 0 = 45/45.)*

### Chi tiết Ngày 7 — 14/12/2026
| Task ID | Mô tả | Trạng thái | Bằng chứng / Ghi chú |
|---|---|---|---|
| `VK-DOC-01` | Final technical design (Kiến trúc, DB V1..V51, Scoring, Traceability) | **VERIFIED** | [VK-DOC-01_FINAL_TECHNICAL_DESIGN.md](./day7/VK-DOC-01_FINAL_TECHNICAL_DESIGN.md) |
| `VK-DOC-02` | Final evaluation chapter (DRAFT chờ H4 & Hosted LLM) | **CODE_DONE (DRAFT)** | [VK-DOC-02_FINAL_EVALUATION_CHAPTER.md](./day7/VK-DOC-02_FINAL_EVALUATION_CHAPTER.md) |
| `VK-REL-01` | Independent cross-review Candidate-to-HR journey | **VERIFIED** | `EndToEndCoreProductFlowIntegrationTest` + `ApplicationUnpublishedJobRuleTest` + `ApplicationDuplicateProtectionTest` (`16/16` PASS); Browser E2E ghi nhận `NOT_RUN (GK)` tại [VK-REL-01_CROSS_REVIEW.md](./day7/VK-REL-01_CROSS_REVIEW.md) |
| `VK-REL-02` | Release revision & auditable manifest | **VERIFIED** | [VK-REL-02_RELEASE_MANIFEST.json](./day7/VK-REL-02_RELEASE_MANIFEST.json) (`release_verdict = BLOCKED`) |
| `VK-REL-03` | Final technical package review | **BLOCKED** | Đã kiểm toán sơ bộ gói VK + `docs/task-evidence/gia-khang-acceptance/` tại [VK-REL-03_PACKAGE_AUDIT.md](./day7/VK-REL-03_PACKAGE_AUDIT.md); chờ ZIP nghiệm thu cuối của Gia Khang |
