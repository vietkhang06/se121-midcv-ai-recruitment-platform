# Prompt QA toàn bộ task Gia Khang ngày 08–14/12

Bạn là QA/engineering agent trên checkout `D:\UIT-2026_2027_HK1\DoAn1\14-12-2026\se121-midcv-ai-recruitment-platform`. Người giao việc là Gia Khang. Hãy **thực thi** kiểm thử, không chỉ viết kế hoạch. Trước khi làm, đọc `AGENTS.md`, sáu tài liệu SSOT được liệt kê trong đó, checklist chung `D:\Personal\Downloads\SE121_Checklist_7_ngay_Viet_Khang_Gia_Khang.md`, `reports/GK_15_TASKS_EXECUTION_20261216.md`, `reports/GK_H4_A_B_INTAKE_20261216.md` và `reports/GK_PARTIAL_H4_FOLLOWUP_20261216.md`. Giữ nguyên diff người khác. Không sửa ZIP/nhãn/raw metric của VK.

## Quy tắc đánh giá

1. Trích đúng **42 mã GK** trong checklist chung, theo ngày mục tiêu; không thay bằng mã từ file context tách riêng. Mỗi task có: điều kiện DONE gốc, lệnh/luồng kiểm, loại bằng chứng (live API/DB/FE, fixture, tài liệu, review độc lập), kết quả PASS/FAIL/SKIP/NOT_RUN, vấn đề còn mở, trạng thái cuối.
2. `DONE` chỉ khi toàn bộ điều kiện gốc được chứng minh trên revision hiện tại. Test đơn lẻ PASS không nâng cả task. `DONE_PROVISIONAL` dành riêng đầu vào H4 kỹ thuật chưa đạt human attestation. Không biến dữ liệu synthetic/agent-assisted thành human gold. Không đổi `SKIP` thành PASS.
3. Chụp exit code, số ca chạy, timestamp, revision, service health, ID QA cần thiết và đường dẫn trace/ảnh. Không ghi token, mật khẩu, URL OAuth chứa state/code, PII thật vào báo cáo. Chỉ dùng tài khoản/dataset QA.
4. Kiểm FE bằng Playwright trên app và Backend/Worker/PostgreSQL đang chạy; đối chiếu API và DB khi task yêu cầu. Fixture chỉ chứng minh xử lý UI. Nếu provider Google/GitHub cần tương tác người dùng thật, giữ PARTIAL và ghi bước chưa chạy.
5. Lỗi tái hiện được: xác định ca đỏ, sửa trong scope GK, chạy lại ca đó và gate liên quan; không sửa Backend/Worker thuộc VK khi chưa có quyết định. Báo lỗi VK có request ID/status và expected/actual đã khử bí mật.

## Ma trận theo ngày

- **08/12:** `GK-FE-01` contracts/typecheck/lint/build/login; `GK-AI-01` entitlement tách processing, pending/retry/failure/provisional/final; `GK-AI-02` polling bounded, dừng khi final/unmount; `GK-DATA-01` manifest source/ẩn danh/format/ngành; `GK-DATA-02` guide relevance/extraction và review thử.
- **09/12:** `GK-CV-01` PDF text/DOCX/ảnh-scan/DOC theo hỗ trợ, extraction và FE review; `GK-CV-02` rỗng/hỏng/sai loại/quá cỡ, không orphan DB/storage; `GK-CV-03` 9 vùng và 5 nhóm card; `GK-CV-04` save/reload/network/unsaved; `GK-CV-05` confirm/version/immutable; `GK-DATA-03` nhãn vòng đầu và unknown không đoán.
- **10/12:** `GK-APPLY-01` owner/confirmed/version/preview/stale/submit; `GK-APPLY-02` double click/retry/two tabs một application; `GK-APPLY-03` history/withdraw/pinned snapshot; `GK-MATCH-01` ranking/detail/score/provisional/final/filter/page; `GK-MATCH-02` DTO/nullability/FE mapping, không chế số; `GK-E2E-01` browser upload→review→confirm→apply→HR ranking→evidence.
- **11/12:** `GK-AUTH-01` register/verify/login/logout/reset và Google/GitHub **callback thành công thật**; `GK-HR-01` HR/company verify; `GK-JOB-01` create/edit/publish/close/expired/invalid/filter/apply block; `GK-HR-02` totals/API/DB/>100 page/tenant; `GK-HR-03` shortlist/reject/concurrent conflict/Candidate status; `GK-MATCH-03` CV/user/GitHub provenance, repo/snippet/confidence/recency, 5 gap; `GK-DATA-04` hash/canonical/split/labels/attestation.
- **12/12:** `GK-E2E-02` bounded polling trên pipeline live; `GK-E2E-03` IT GitHub/no-GitHub, non-IT, OCR từ account tới HR decision; `GK-E2E-04` upload/network/AI timeout/schema/duplicate/stale/session/retry; `GK-SEC-01` role/tenant/direct file/report/snapshot/network token; `GK-UI-01` 6 màn × 390/768/1440, keyboard/focus và loading/empty/error/success; `GK-MATCH-04` cùng-case CSV↔API↔DB↔FE score/order/breakdown/evidence, metric tái lập.
- **13/12:** `GK-FE-02` gate cuối; `GK-E2E-05` desktop/mobile/version/snapshot/rescore/AI regression; `GK-UI-02` audit và sửa P1 6 màn; `GK-DEMO-01` dry-run 8–12 phút; `GK-DOC-01` UC/activity/sequence/ảnh/hướng dẫn và VK review; `GK-DOC-02` SRS/checklist M07, nguồn quyết định, mock/live và VK review.
- **14/12:** `GK-REL-01` tự chạy runbook/health/restore; `GK-DEMO-02` demo account mới không can thiệp DB; `GK-DOC-03` report UI/UC/SRS/traceability và VK review; `GK-DEMO-03` video 8–12 phút kèm revision/dataset; `GK-REL-02` acceptance matrix per gate/ngày/người/evidence; `GK-REL-03` evidence ZIP/manifest/checksum và VK secret/PII review.

## Thứ tự thực thi và đầu ra

1. Inventory service và dữ liệu QA; ghi revision/diff. Chạy H4 A/B hash, validator, `recompute.py`, `recompute_extraction.py`, `reports/verify_vk_h4_b_independent.py`. Ghi rõ benchmark **score-only order** khác API order; 4 rank mismatch không phải tie-break. Kiểm pilot FE live nhưng không thay cho cùng-run H4.
2. Chạy FE contracts, typecheck, lint, build; chạy Playwright có ý nghĩa theo nhóm account/job/CV/apply/HR/match/security/UI/E2E. Nạp credential QA qua biến môi trường riêng, không in giá trị. Ghi số ca skip và lý do. Chạy test Backend/Worker tương ứng nếu scope và runtime cho phép.
3. Review ảnh/traces và đối chiếu API/DB cho các task có state/snapshot/score. Kiểm lại regressions sau sửa. Chỉ sửa lỗi quan sát được, báo rõ lỗi chưa tái hiện.
4. Xuất `reports/GK_QA_TOAN_BO_08_14_20261216.md`: 42 dòng mã task, bằng chứng, trạng thái trước/sau, task mới lên DONE, FAIL còn lại, ma trận chưa chạy và lệnh tái kiểm. Không tuyên bố 42/42 DONE nếu thiếu human review, external OAuth, same-run H4 FE hoặc release/video.
