# Gia Khang — lượt sửa và kiểm thử PARTIAL, ưu tiên H4 (16/12/2026)

## Phạm vi và nguồn

- Checklist gốc: `D:\Personal\Downloads\SE121_Checklist_7_ngay_Viet_Khang_Gia_Khang.md`, đặc biệt `GK-DATA-04`, `GK-MATCH-04`, `GK-JOB-01`.
- Báo cáo trước: `reports/GK_H4_A_B_INTAKE_20261216.md` và `reports/GK_15_TASKS_EXECUTION_20261216.md`.
- Checkout: `D:\UIT-2026_2027_HK1\DoAn1\14-12-2026\se121-midcv-ai-recruitment-platform`. Bảo toàn các sửa đổi đang mở; không sửa dữ liệu nhãn, canonical hoặc raw benchmark trong ZIP VK.

## Kiểm lại H4 A/B

| Kiểm tra vừa chạy | Kết quả |
|---|---|
| SHA-256 ZIP A | `A0B3242E62D278C35BDF2B8CAA48540131C617A6959B099750AD218D7629B1CC`, khớp báo cáo tiếp nhận |
| SHA-256 ZIP B | `993A7A52733C62BAF3D7A0E68C6833897323F05842F9D1E363E7DD741F2D73EF`, khớp báo cáo tiếp nhận |
| `A/validate_provisional.py` | `PROVISIONAL_STRUCTURE_OK`: 42 nguồn, 120 cặp, split 30/90; human attestation **không đạt** |
| `B/recompute.py` | `RECALC_OK 120 528 30` |
| `B/recompute_extraction.py` | `EXTRACTION_RECALC_ALL_OK 70` |
| `reports/verify_vk_h4_b_independent.py` | `RAW_API_DB_INSPECTION_AGREEMENT 120`; Micro F1 `0.9580838323353293`; evaluation P@3 `0.6666666667`, P@5 `0.4444444444`, NDCG@3 `0.9926751612`, NDCG@5 `0.9931454182` theo **score-only locked order** |

Script độc lập vẫn phát hiện `TIE_SCORE_GROUPS 0`, `RANK_MISMATCH_COUNT 4`. Bốn vị trí khác do API ưu tiên số `requiredSkillsMissing` rồi mới tới `overallScore`; không được mô tả là tie-break. `134 MATCH jobs / 120 applications` chưa thể giải thích đến mức row-level vì ZIP B thiếu export từng processing job.

### FE thực tế

- Lần đầu test `gk-h4-fe-current-pilot-live.spec.ts` FAIL vì dùng JD QA cũ không còn application `PGVECTOR_READY` (`ready=0`). Đây là lỗi dữ liệu đầu vào của test, không phải lỗi đã chứng minh ở FE.
- Chạy lại `python reports/run_gk_h4_backend_pair.py`: cặp nguồn `JD-IT-02` / `CV-IT-03` qua Backend + Worker thật, application `02317189-e26f-4024-b57b-2bc94ddda8d7`, JD QA `d47e36ba-a84a-41f2-b986-b1de94780699`, `PGVECTOR_READY`, score `19.29`. Raw pilot: `docs/handoff/gk-h4-provisional/pilot_backend_pair_raw.json`.
- Dùng đúng JD mới, mở rộng Playwright `gk-h4-fe-current-pilot-live.spec.ts` để so ID, thứ tự **và điểm số hiển thị** với API Backend hiện tại; chạy lại **1/1 PASS**. Đây là pilot một cặp trên revision GK hiện tại; run VK H4 120 cặp có revision/DB khác và ZIP B không có DB dump, nên vẫn thiếu đối chiếu FE trên **cùng case, cùng run**.

**Trạng thái:** `GK-DATA-04 = DONE_PROVISIONAL`, chưa `DONE_OFFICIAL` vì không có review/attestation độc lập của người thứ hai. `GK-MATCH-04 = PARTIAL/UNBLOCKED`, chưa DONE theo điều kiện checklist. Gói A/B đã đủ và không còn BLOCKED vì thiếu tệp. Không tự tạo người review hay coi pilot GK là benchmark VK.

## GK-JOB-01

Thêm `frontend/e2e/gk-job-edit-filter-live.spec.ts`. Ca mới chạy trên stack thật **1/1 PASS**: đăng nhập HR QA, tạo draft, publish, sửa title/location/vacancy, đối chiếu API detail, lọc theo location mới/cũ, mở FE detail và close; public search không còn hiển thị tin đóng. Bộ `gk-1113-job-catalog-live.spec.ts` **4/4 PASS** với search và 390/768/1440 px. Ca negative đã PASS ở báo cáo trước.

**Trạng thái:** `GK-JOB-01 = PARTIAL`. Đã đóng khoảng trống edit/filter; ca JD hết hạn theo thời gian thật và ma trận input salary/vacancy/deadline trên FE vẫn chưa đủ bằng chứng để tick DONE.

## Gate kỹ thuật và kết luận

`npm run typecheck` exit 0; `git diff --check` exit 0. Trong lượt này **không có task nào được nâng lên DONE theo toàn bộ tiêu chí gốc**. `GK-JOB-01` và `GK-MATCH-04` có thêm bằng chứng live; hai H4 giữ đúng trạng thái provisional/partial. Các task PARTIAL khác giữ trạng thái ở báo cáo 15 task cho tới khi chạy đủ ma trận tương ứng.
