# Nghiệm thu 15 task Gia Khang còn PARTIAL — 16/12/2026

## Phạm vi và chuẩn đánh giá

Áp dụng [prompt thực thi](../PROMPT_THUC_THI_KIEM_THU_15_TASK_GK_20261216.md) trên checkout `D:\UIT-2026_2027_HK1\DoAn1\14-12-2026\se121-midcv-ai-recruitment-platform`, HEAD `6795e8e` và diff đang mở. Đối chiếu checklist chung tại `D:\Personal\Downloads\SE121_Checklist_7_ngay_Viet_Khang_Gia_Khang.md`. `GK-DATA-04` và `GK-MATCH-04` tạm hoãn theo yêu cầu, không nằm trong 15 dòng này. DONE chỉ khi đủ toàn bộ tiêu chí gốc; một ca live PASS không đại diện cho ma trận chưa chạy.

## Bằng chứng chạy thực tế

- Docker PostgreSQL/Mailpit healthy; Backend `/actuator/health`, Worker `/docs`, FE `/` trả 200. QA account/JD/CV riêng lưu private trong `D:\Personal\Downloads\SE121_GK_15_TASKS_20261216\`; không đưa mật khẩu/token vào báo cáo.
- FE contracts `81/81 PASS`; typecheck exit 0; lint exit 0 với **53 warnings** và 0 errors; `npm run build` exit 0 (52 static pages). `git diff --check` exit 0. FE đang trả HTTP 200 ở port 3000 sau build; lệnh mở thêm production server gặp `EADDRINUSE` vì dev server đã có trên cổng này, không tính là lỗi build.
- Public job catalog/detail và kiểm accessibility ở 390/768/1440px: `12/12 PASS` (`gk-1113-job-catalog-live.spec.ts`, `gk-1113-ui-accessibility.spec.ts`). Trong đó accessibility và CV editor/Quick Apply state có fixture được kiểm soát, không gọi là Backend live.
- Fullstack role/tenant isolation qua browser và API: `4/4 PASS` (`fullstack-live-acceptance.spec.ts`). Application workflow, recruiter detail, OAuth registration fixture `18/18 PASS`, không chứng minh provider Google/GitHub thật.
- Fresh HR FE register → Mailpit verify → Admin approve company → salary/vacancy negative → publish/close → guest status: `1/1 PASS` (`gk-1113-hr-onboarding-live.spec.ts`).
- Fresh PDF → AI Worker extract/structure → review/confirm → apply → ranking `PGVECTOR_READY` trên JD đủ AI: `3/3 PASS` với ba account/JD QA mới (`fullstack-cv-pipeline-live.spec.ts`). Nhánh Standard `PACKAGE_NOT_ELIGIBLE`: `1/1 PASS` ở vòng trước. Test đã dùng bounded polling và in trạng thái cuối nếu timeout.
- HR shortlist → stale decision `409` từ session thứ hai → audit actor/time → Candidate thấy shortlist → HR reject → Candidate thấy reject → audit: `1/1 PASS` trên application QA `610d18ce-cdd4-4906-87c1-916ecbab5ba4` (`gk-1113-hr-decision-live.spec.ts`). Đây là hai session cùng HR, chưa kiểm hai HR khác danh tính.
- Ma trận live 7 ảnh/mỗi viewport cho CV library/editor, Candidate application, Quick Apply, Job detail, HR workspace/ranking: `3/3 PASS` sau khi siết điều kiện chờ ID application và heading ranking, 21 ảnh tại `D:\Personal\Downloads\SE121_GK_15_TASKS_20261216\live-ui\`. Bản đầu chụp trạng thái loading vì wait test chưa đủ nên đã bỏ khỏi bằng chứng. Ảnh ranking 390px sau sửa bố cục bảng đã chụp lại, ca targeted `1/1 PASS`.
- Lỗi UI phát hiện từ ảnh live: bảng ranking mobile ép tên ứng viên thành từng ký tự. Sửa `CandidateRankingTable.tsx`: chiều rộng tối thiểu 960px và vùng cuộn ngang có tên/keyboard focus; giữ toàn bộ cột và hành động. Bộ phát hiện UI `impeccable detect --json --changed` trả `[]`.

## Trạng thái theo task

| Task | Trạng thái | Đã chứng minh; thiếu gì để DONE |
|---|---|---|
| GK-AUTH-01 | PARTIAL | HR mới qua FE/Mailpit PASS; chưa chạy Google/GitHub provider thật, reset/logout/cancel/repeat và Candidate fresh đầy đủ. |
| GK-JOB-01 | PARTIAL | Create/publish/close, salary/vacancy invalid, public catalog/detail PASS; còn edit, deadline/expired, filter và draft/closed apply negative đầy đủ. |
| GK-HR-02 | **DONE** | JD QA có 101 application qua API; DB `101|101` (tổng/ID duy nhất), API phân trang 100+1 không trùng; FE HR list/dashboard/Kanban 101, search và status filter đúng; tenant khác bị chặn. |
| GK-HR-03 | **DONE** | FE HR shortlist/reject, session stale `409`, audit actor/time, Candidate reload thấy đúng hai status, không auto-reject theo điểm. |
| GK-MATCH-03 | PARTIAL | Có application AI-eligible/PGVECTOR_READY live; chưa nghiệm thu đủ CV claims vs user-added vs GitHub repo/snippet/confidence/recency và năm nhóm gap trên FE/API. |
| GK-E2E-02 | **DONE** | Bounded polling đã sửa; fresh PDF Worker→confirm→apply, AI-eligible PGVECTOR_READY và Standard PACKAGE_NOT_ELIGIBLE đều PASS. |
| GK-E2E-03 | PARTIAL | Có phần PDF→apply và HR decision live; chưa đủ IT GitHub/no-GitHub, non-IT, scan/OCR/gap từ account tới quyết định bằng UI. |
| GK-E2E-04 | PARTIAL | Stale decision `409` và controlled UI retry PASS; chưa chạy lỗi upload, mất mạng/reconnect, timeout/schema AI, duplicate/session expiry đầy đủ trên live. |
| GK-SEC-01 | PARTIAL | Role/tenant browser+API `4/4 PASS`; chưa đủ direct file/report/snapshot, session cũ và kiểm network log không lộ token toàn ma trận. |
| GK-UI-01 | PARTIAL | Public catalog/detail, accessibility fixture và 21 ảnh live 3 viewport; loading/empty/error/success của cả sáu màn chưa đủ. |
| GK-E2E-05 | PARTIAL | Candidate/HR live desktop/mobile một số luồng; chưa đủ CV version/snapshot/rescore/AI states và trace sau mọi sửa cuối. |
| GK-UI-02 | PARTIAL | Một số nhãn/score presentation đã được sửa trong diff sẵn có; chưa đủ audit P1 toàn sáu màn và ảnh sau fix cho mọi trạng thái. |
| GK-DEMO-01 | PARTIAL | Có data QA và script cũ; chưa dry-run 8–12 phút đầy đủ GitHub/gap/fallback trên một phiên live. |
| GK-DOC-01 | PARTIAL | Có tài liệu flow; chưa chốt sơ đồ/ảnh của revision cuối và VK review phần Backend/AI. |
| GK-DOC-02 | PARTIAL | Đã đối chiếu SSOT và SRS DOCX v0.1 đọc thực tế; bản SRS còn nhiều `[CẦN BỔ SUNG]`; chưa cập nhật toàn bộ chỗ M07 consent cũ và VK review. |

## Bổ sung kiểm thử live trên máy — cùng ngày 16/12

FE `:3000`, Backend `:8080`, Worker `:8000` đều trả HTTP 200; Docker PostgreSQL/Mailpit healthy trước khi chạy. Các lệnh dưới đây chạy bằng `npx playwright test <spec> --project=chromium-desktop` với `MIDCV_E2E_WEB_URL=http://localhost:3000` và credential QA qua biến môi trường, không in secret.

| Task | Test và kết quả thật | Trạng thái sau bổ sung |
|---|---|---|
| GK-AUTH-01 | `gk-auth-reset-live.spec.ts` **1/1 PASS**: Candidate QA mới đăng ký/xác minh Mailpit; form FE quên/reset mật khẩu; old access và old password trả 401; new password đăng nhập 200; link reset dùng lần hai trả 400. | PARTIAL vì Google/GitHub provider thật/cancel/repeat chưa chạy. |
| GK-JOB-01 | `gk-job-negative-live.spec.ts` **1/1 PASS**: deadline quá khứ không publish; draft và closed không nhận application qua API; FE job đóng khóa nút Apply. | PARTIAL vì edit/filter và ca hết hạn theo thời gian thật chưa đủ. |
| GK-HR-02 | `seed_gk_hr_pagination_qa.py` tạo **101 Candidate verified, 101 CV confirmed, 101 application** qua API thật trên JD QA `8bb0d778-9a50-423b-96ea-b4b4e2f1506c`; `gk-hr-pagination-live.spec.ts` **1/1 PASS** trên bản cuối: API page 0/1 trả 100+1, `totalElements=101`, 101 ID duy nhất; DB `select count(*),count(distinct id)` trả `101|101`; tenant khác bị chặn; FE HR list/dashboard/Kanban hiện 101, status filter Submitted=101/Shortlisted=0 và tìm được Candidate thứ 101. Credential/IDs private trong `D:\Personal\Downloads\SE121_GK_15_TASKS_20261216\hr_pagination_private.json`. | **DONE** theo phạm vi HR workspace/pagination trong checklist. |
| GK-MATCH-03 | `gk-match-inspection-live.spec.ts` **1/1 PASS** trên application QA `37cb4690-c992-48a7-82d9-191bef3054c7`: `PGVECTOR_READY`, detail access, 5 nhóm factor bắt buộc/preferred/experience/education/project; FE hiện giải thích và thiếu GitHub đúng theo API `NOT_CONNECTED`, evidence 0. | PARTIAL vì cần repo/snippet/confidence/recency có dữ liệu thật và roadmap 5 nhóm gap. |
| GK-E2E-04 | `gk-failure-recovery-live.spec.ts` **1/1 PASS**: file `.txt` bị chặn, duplicate apply bị chặn, bearer sai trả 401; browser request CV list bị cố ý ngắt và FE hiện lỗi rồi “Thử lại” phục hồi. Lần đầu FAIL do bộ chọn test không khớp URL query, đã sửa và chạy lại PASS. | PARTIAL vì AI timeout/schema, reconnect rộng hơn và session expiry thực chưa đủ. |
| GK-SEC-01 | `gk-security-object-live.spec.ts` **2/2 PASS**: Candidate B không đọc CV/review/download/application của A; HR tenant B không đọc application/file/audit tenant A; Candidate/HR không đọc Admin reports; Admin đọc được; anonymous bị từ chối. | PARTIAL vì FE direct URL, network token audit và stale session theo toàn ma trận chưa đủ. |
| GK-E2E-05 | `gk-snapshot-rescore-live.spec.ts` **1/1 PASS**: tạo bản CV mới/confirm, số version tăng 1; application đã nộp giữ `appliedCvVersionId` và snapshot byte-for-byte; HR recalculate trả 200. Lần đầu test dùng DTO Candidate không chứa snapshot nên FAIL giả, đổi sang DTO recruiter đúng contract và chạy lại PASS. | PARTIAL vì FE snapshot/rescore/AI states và regression đầy đủ chưa chạy. |

### Bổ sung OAuth/OCR

- `gk-oauth-start-cancel-live.spec.ts`: **2/2 PASS**. Google và GitHub đã cấu hình client ID, Backend tạo authorization URL đến đúng provider, có state; callback `access_denied` trả lỗi cancel, dùng lại state bị từ chối. **Chưa** có đăng nhập thành công qua chính tài khoản Google/GitHub, nên `GK-AUTH-01` vẫn PARTIAL. Lệnh kiểm chỉ đọc host redirect, không in client ID/state/cookie.
- Nhánh OCR ảnh tiếng Việt trong `fullstack-cv-pipeline-live.spec.ts`: **1/1 PASS** qua Worker thật, khoảng 45 giây. `gk-ocr-review-ui-live.spec.ts`: **1/1 PASS**; raw text OCR không rỗng và Candidate mở đúng CV trong editor FE. Lần đầu bài test tìm tiêu đề trong body text nhưng tiêu đề nằm ở giá trị input; sửa assertion rồi PASS. Điều này bổ sung OCR cho `GK-E2E-03`, nhưng chưa đủ IT GitHub/non-IT và luồng từ đầu đến HR decision trên từng nhóm.

FE typecheck và lint `--quiet` exit 0, `git diff --check` exit 0 sau các bài test mới. Build đã PASS trước đó; thay đổi sau build chỉ ở test/script/báo cáo.

`GK-HR-02`, `GK-HR-03` và `GK-E2E-02` DONE; 12 task khác giữ PARTIAL theo checklist gốc. Các ca trên là dữ liệu/sản phẩm thật trên máy, ngoại trừ lỗi mạng được tiêm ở tầng browser để kiểm phục hồi. Không coi redirect OAuth hay fixture provider là callback thật.

## Kiểm thử thực tế còn cần làm

1. **Trên FE với tài khoản/provider thật:** GK-AUTH-01 (Google/GitHub success/cancel/repeat/reset), GK-JOB-01 (edit/expired/filter/apply negative), GK-HR-02 (>100 application, tổng/Kanban/pagination), GK-MATCH-03 (repo/snippet/gap trên AI-eligible), GK-E2E-03 (4 nhóm CV/JD), GK-E2E-04 (offline/reconnect/session/AI fault), GK-SEC-01 (file/report/snapshot direct URL), GK-UI-01/02 (mọi state và ảnh), GK-E2E-05 (version/snapshot/rescore).
2. **Dry-run người dùng:** GK-DEMO-01 trong 8–12 phút; ghi checkpoint và thời gian thật.
3. **Review chéo:** GK-DOC-01/02 cần VK xác nhận phần API/Worker/SRS sau khi tài liệu cập nhật. Không đánh dấu DONE thay người review.

Sau lượt bổ sung, ba task DONE được chứng minh bằng live test trên dữ liệu QA; 12 task còn PARTIAL vì ma trận tiêu chí gốc chưa đủ, không phải tất cả đều lỗi sản phẩm. Các ca fixture và ảnh loading không được tính là live DONE.
