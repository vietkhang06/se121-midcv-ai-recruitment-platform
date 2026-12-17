# Hướng dẫn QA toàn bộ task Gia Khang 08–14/12

**Phạm vi:** 42 mã `GK-*` trong checklist chung `D:\Personal\Downloads\SE121_Checklist_7_ngay_Viet_Khang_Gia_Khang.md`. Đây là kịch bản để Gia Khang thao tác trực tiếp, đối chiếu kết quả và ghi bằng chứng. Trạng thái ban đầu nằm ở `reports/GK_QA_TOAN_BO_08_14_20261216.md`; một bước PASS không tự chuyển cả task thành DONE.

## Tái hiện PR #72 trên máy khác

Dùng PowerShell tại gốc repo, Java 21, Maven, Node và Chrome. Trong frontend chạy `npm ci`, `npm run test:contracts`, `npm run build`, `npm run start`. Chạy Backend theo cấu hình dev của dự án, PostgreSQL/pgvector riêng đã migrate đến V57, Mailpit và Worker. Kiểm tra DB đích trước khi ghi dữ liệu. Nếu V52 cũ có tên withdrawal_and_ranking_sources, dùng DB QA mới theo master và tạo lại dữ liệu. Không sửa lịch sử Flyway của DB dùng chung.

Dùng `-FromEnvironment` cho ba nhóm dưới đây. Chế độ này bỏ qua đường dẫn cá nhân, XML và tệp JSON của Gia Khang. Tất cả tên biến trong bảng cần thêm tiền tố `MIDCV_E2E_`. Nạp mật khẩu từ kho bí mật vào phiên PowerShell cục bộ.

| Nhóm | Biến bắt buộc và cách chọn |
|---|---|
| Cả ba | API_URL là URL gốc Backend local, không gồm /api/v1. HR_A_EMAIL, HR_A_PASSWORD của HR công ty VERIFIED. HR_A_JOB_ID là JD đã đăng có yêu cầu và quyền AI. HR_A_APPLICATION_ID là đơn đã chấm PGVECTOR_READY thuộc JD, HR có quyền xem chi tiết. |
| RESCORE và STABLE | CANDIDATE_EMAIL, CANDIDATE_PASSWORD của chủ đơn. CV_ID lấy từ appliedCvId của GET /api/v1/recruiter/applications/{id}. Dùng CV thử riêng đã xác nhận, không có chỉnh sửa chưa lưu. Mỗi lần RESCORE tạo thêm một bản CV và chấm lại đơn. |
| STABLE và LIVE3 | WEB_URL là URL FE local. DEMO_EMAIL, DEMO_PASSWORD của HR có quyền xem GITHUB_APP (ID đơn có inspection PUBLIC_ONLY, có ngôn ngữ và repo). Bảng xếp hạng HR A cần ít nhất hai ứng viên khác tên. |
| STABLE | FRESH_JOB_ID là JD đang mở mà Candidate chưa nộp. Đơn HR_A_APPLICATION_ID phải có GitHub chưa liên kết để kiểm nhánh thiếu bằng chứng. |

```powershell
$env:MIDCV_E2E_WEB_URL = 'http://localhost:3000'
$env:MIDCV_E2E_API_URL = 'http://localhost:8080'
# Nạp các biến tài khoản và ID ở bảng trên trước khi chạy.
powershell -NoProfile -File reports/run_gk_full_qa.ps1 -FromEnvironment -Group RESCORE
powershell -NoProfile -File reports/run_gk_full_qa.ps1 -FromEnvironment -Group STABLE
powershell -NoProfile -File reports/run_gk_full_qa.ps1 -FromEnvironment -Group LIVE3
```

Nếu FE build với API mặc định nhưng Backend dùng cổng khác, đặt thêm `MIDCV_QA_BACKEND_PORT` bằng cổng API_URL và cho phép origin WEB_URL ở CORS. Ví dụ vòng tích hợp dùng 3072 và 18072. Với RESCORE, đặt WEB_URL đến FE đang chạy để Playwright không tự khởi động FE. Kết quả mặc định ở `$env:TEMP/midcv-qa/group_*/results.json` hoặc chỉ định `-OutputRoot`. LIVE3 là tập con 03, 16, 17 của STABLE. Không tính SKIP là đạt.

RESCORE kiểm ID CV, phiên bản đã nộp và snapshot, tạo phiên bản mới khác ID, gọi POST chấm lại đồng bộ rồi đợi Match Inspection tối đa 90 giây. Phải khớp applicationId, cvVersionId, jdVersionId, overallScore và PGVECTOR_READY. Điểm có thể giữ nguyên vì đơn vẫn ghim phiên bản cũ.

## 0. Chuẩn bị một lần

1. Mở `http://localhost:3000`. Các trang hỗ trợ: việc làm `/jobs`, đăng ký `/register`, đăng nhập `/login`, thư viện CV `/candidate/cvs`, đơn của tôi `/candidate/applications`, HR `/recruiter`, việc làm HR `/recruiter/jobs`.
2. Nếu ứng dụng không mở: trong PowerShell tại thư mục dự án, chạy `docker compose ps`, rồi `Invoke-WebRequest http://localhost:8080/actuator/health -UseBasicParsing`, `Invoke-WebRequest http://localhost:8000/openapi.json -UseBasicParsing`, `Invoke-WebRequest http://localhost:3000/jobs -UseBasicParsing`. Docker chỉ chạy PostgreSQL/Mailpit ở setup hiện tại; Backend/Worker/FE có thể đang là tiến trình host. Không tự `docker compose down -v` hoặc reset DB QA.
3. Dùng ít nhất **2 Candidate, 2 HR thuộc 2 công ty**, 1 Admin, 1 JD Standard và 1 JD có gói AI. Tạo account QA mới nếu cần. Mail xác minh/reset xem tại `http://localhost:8025`. Dùng browser profile/incognito khác nhau cho các role để không lẫn session. Không dùng dữ liệu cá nhân thật khi chụp ảnh/trace.
4. Với mỗi ca, ghi: mã task, thời gian, role, URL, CV/JD/application ID, bản CV/JD, expected, actual, PASS/FAIL/SKIP, ảnh/trace. Nếu FAIL, chụp màn hình và mã HTTP ở Network, không chụp token/cookie/OAuth `code`/`state`.

## 1. Các hành trình tự thao tác trên FE

### A — Account và HR onboarding (`GK-AUTH-01`, `GK-HR-01`)

> Gia Khang xác nhận PASS thủ công cả 4 bước gồm đăng nhập Google, đăng nhập GitHub, kiểm tra callback/role/dữ liệu tài khoản và đăng xuất rồi đăng nhập lại.

1. Tại `/register`, tạo Candidate mới; mở Mailpit để lấy link xác minh, đăng nhập, đăng xuất và đăng nhập lại. Thử email trùng, mật khẩu sai và link xác minh dùng lại. **PASS:** tài khoản chưa xác minh không dùng được quyền cần xác minh; xác minh xong login đúng role; lỗi có thông báo rõ.
2. Tại `/forgot-password`, yêu cầu reset; mở link ở Mailpit, đổi mật khẩu. **PASS:** mật khẩu cũ và phiên cũ bị từ chối, mật khẩu mới đăng nhập được, link reset không dùng lại được.
3. Trên màn login chọn Google rồi GitHub. Tự hoàn tất authorization bằng tài khoản provider QA; kiểm callback đưa về đúng Candidate/HR, hồ sơ và role vẫn đúng khi đăng nhập lại. Thử Cancel và đăng nhập lặp. **PASS thật** chỉ khi hoàn tất callback/provider; chỉ thấy trang Google/GitHub hoặc redirect URL là chưa đủ.
4. Tạo HR mới ở `/register`, nhập công ty. Trước xác minh, thử publish JD; sau đó Admin duyệt công ty qua giao diện Admin và thử lại. **PASS:** công ty PENDING bị chặn publish, VERIFIED mới publish; không chỉnh DB để vượt bước.

### B — JD public/HR (`GK-JOB-01`, một phần `GK-UI-01/02`)

1. HR vào `/recruiter/jobs/new`: tạo draft, sửa title/location/salary/vacancy/deadline/requirements, publish. Candidate vào `/jobs`, tìm bằng title/location, mở detail; so lại dữ liệu public với HR. Sửa JD, refresh catalog/detail. **PASS:** chỉ thấy giá trị mới, filter không mất/nhân đôi tin.
2. Thử salary âm, min > max, vacancy không hợp lệ, deadline quá khứ; kiểm thông báo FE và không publish trái quy tắc. Tạo một JD deadline gần hiện tại để kiểm trạng thái **sau khi thật sự hết hạn**; trước thời điểm đó không đánh dấu ca expiry PASS. Đóng JD rồi thử Apply từ Candidate. **PASS:** draft/closed/expired không nhận đơn; FE không đưa nút Apply khả dụng khi bị chặn.

### C — CV upload, editor, version (`GK-CV-01` đến `GK-CV-05`, `GK-AI-01/02`, `GK-UI-01/02`)

1. Candidate mở `/candidate/cvs`: upload lần lượt PDF có text, DOCX, PNG/JPG hoặc scan PDF có chữ; DOC nếu hệ thống công bố hỗ trợ. Với mỗi file, chờ processing có giới hạn, mở review và so raw text/section với file gốc. **PASS:** extraction không bịa thông tin, file scan có OCR, failure/retry rõ và không kẹt loading. Ghi từng định dạng riêng.
2. Upload file rỗng, hỏng, sai loại và quá dung lượng cấu hình. **PASS:** bị chặn rõ, không có CV/version/file mồ côi. Đối chiếu orphan cần API/DB/storage, chỉ nhìn FE chưa đủ.
3. Mở builder: rà 9 khu vực personal/summary/skills/experience/projects/education/certifications/languages/links; thêm/sửa/xóa 5 nhóm card, chip/autocomplete. Save, reload, chuyển trang khi chưa lưu, thử ngắt mạng/retry. **PASS:** dữ liệu đã lưu còn nguyên, bản chưa lưu được cảnh báo hoặc giữ an toàn, không ghi đè bản confirmed.
4. Confirm CV, ghi version ID; sửa CV confirmed để tạo draft/version mới. **PASS:** bản cũ còn xem được, application cũ vẫn ghim version/snapshot cũ, draft không Apply/match được.
5. Khi có đơn AI, xem trạng thái queued/running/retry/failed/provisional/final. **PASS:** score null không bị diễn giải là phải nâng gói; polling dừng khi final/lỗi, không tạo đơn/job mới. Nếu không tạo được trạng thái lỗi thật, ghi `NOT_RUN` cho nhánh đó.

### D — Apply và lịch sử (`GK-APPLY-01/02/03`, `GK-E2E-01/02/05`)

1. Candidate chọn JD published, bấm Apply, chọn đúng CV confirmed của mình; ghi version/snapshot ở preview và application ID sau submit. Thử CV draft/khác owner, stale JD, và preview tùy quyền JD. **PASS:** không dùng checkbox consent làm gate AI; submit hợp lệ tới đúng application.
2. Bấm submit hai lần hoặc mở hai tab và submit cùng JD. **PASS:** chỉ một application thắng; UI giải thích duplicate/conflict và mở đúng đơn từ server.
3. Vào `/candidate/applications`, mở đơn, xem version đã nộp, score/evidence khi có. Sửa CV sau Apply và reload đơn; thử Withdraw theo UI/contract. **PASS:** đơn cũ không đổi sang CV mới, Withdraw không xóa audit/snapshot. Nếu UI không có Withdraw hoặc Backend từ chối ngoài contract, ghi lỗi cụ thể.

### E — HR workspace, ranking, evidence (`GK-HR-02/03`, `GK-MATCH-01/02/03/04`)

1. HR mở `/recruiter`, `/recruiter/jobs/<JD_ID>/applications`, `/recruiter/jobs/<JD_ID>/ranking`; so tổng đơn, search, filter, Kanban, pagination. Dùng JD QA có **101 đơn** đã seed; ID nằm trong `D:\Personal\Downloads\SE121_GK_15_TASKS_20261216\hr_pagination_private.json` (trường `job_id`), owner credentials ở tệp QA tenant tương ứng. **PASS:** trang 100+1 không trùng ID, tổng 101, Candidate thứ 101 tìm được; HR công ty khác không đọc được.
2. Mở một application AI eligible và so ranking row → detail → Candidate report: status, score, breakdown, evidence, snapshot/version, required vs preferred. **PASS:** điểm/thứ tự/nguồn bằng API; null/unknown không hóa thành 0 hoặc kết luận xấu. H4 benchmark chỉ PASS cùng-run nếu chính case trong CSV VK được truy cập trên FE của đúng DB/revision H4; pilot GK hiện tại không thay thế bước này.
3. Với Candidate nối GitHub thật và có public repo, kiểm link repo/snippet, confidence, recency, CV claim, user-added và GitHub evidence tách riêng; rà 5 nhóm gap (`MET`, `MISSING_MANDATORY`, `MISSING_PREFERRED`, `RELATED_TO_LEARN`, `EVIDENCE_MISSING`) và roadmap neo JD. **PASS:** repo/link thật mở được, GitHub thiếu dữ liệu được ghi là thiếu, roadmap không tự sửa CV. Gói H4 B có 0 GitHub active nên không chứng minh nhánh này.
4. HR Shortlist/Reject bằng UI; mở hai phiên HR để thử quyết định đồng thời. Candidate reload để xem kết quả. **PASS:** stale action báo conflict, audit actor/time đúng, điểm AI không tự Reject.

### F — Recovery, bảo mật, responsive (`GK-E2E-03/04/05`, `GK-SEC-01`, `GK-UI-01/02`)

1. Lặp hành trình A→E cho: IT/GitHub, IT/no-GitHub, non-IT, scan/OCR. Ghi một hàng cho mỗi nhóm; không suy 4/4 từ một PDF PASS. Kiểm snapshot/rescore sau sửa CV, desktop và mobile.
2. Trên Chrome DevTools chọn Network → Offline ngay khi tải CV hoặc mở danh sách, rồi Online/Retry. Thử hết phiên, duplicate, stale; AI timeout/schema cần môi trường QA tiêm lỗi có kiểm soát. **PASS:** không mất đơn, không treo spinner, không tạo điểm giả; sau retry khôi phục đúng dữ liệu.
3. Dùng Candidate B và HR công ty B truy cập trực tiếp URL CV, file, application, report, snapshot của A; thử Admin report bằng Candidate/HR. **PASS:** server trả 401/403/404 phù hợp, không chỉ ẩn nút. Trong Network/console không lộ key/token. Không chia sẻ URL chứa token.
4. Kiểm sáu màn Job Detail, CV Library, editor/review, Quick Apply, HR workspace/ranking, Candidate inspection ở 390/768/1440 px. Tab/Shift+Tab/Enter/Escape, focus, tên nút/label, tràn ngang và loading/empty/error/success. **PASS:** mọi màn/trạng thái có bằng chứng; ảnh viewport thường của lần chạy trước chưa đủ đóng toàn task.

### G — Demo và release (`GK-DEMO-01/02/03`, `GK-DOC-01/02/03`, `GK-REL-01/02/03`)

1. Dry-run 8–12 phút trên account/JD/CV định danh, quay màn hình: account mới → upload → review → confirm → Apply → ranking/evidence/gap → HR decision. Ghi thời gian checkpoint, revision và dataset; nêu fallback/nhánh lỗi. `GK-DEMO-01/02/03` chỉ PASS khi có script, lần chạy live từ account mới và video cuối phù hợp.
2. Đối chiếu UC/activity/sequence/SRS với luồng vừa chạy; bỏ rule cũ `M07 consent=true`, phân biệt mock/live, ghi OPEN thật. VK review phần API/DB/AI bằng văn bản. Không tự ký review thay VK.
3. Tự chạy runbook VK trên bản sao QA; ghi lệnh, health, backup/restore kiểm dữ liệu. Lập acceptance matrix từng gate với ngày/người chạy/ID/evidence; gom ảnh, trace, log, raw metric, video vào ZIP, đối chiếu manifest/checksum chuẩn VK và xin VK kiểm secrets/PII trước khi chia sẻ. Chưa có video/review/restore thì để `NOT_VERIFIED`.

## 2. Phần chạy lệnh tối ưu, không cần thao tác FE

Mở PowerShell ở thư mục dự án D. Chạy theo thứ tự, chỉ chạy lại nhóm có thay đổi; lưu output và exit code. Các lệnh H4 dùng bản giải nén có sẵn, **không sửa ZIP VK**.

```powershell
$Project = 'D:\UIT-2026_2027_HK1\DoAn1\14-12-2026\se121-midcv-ai-recruitment-platform'
Set-Location $Project
git rev-parse --short HEAD
git diff --check
Set-Location "$Project\frontend"
npm run test:contracts
npm run typecheck
npm run lint -- --quiet
npm run build
```

FE gate PASS khi mỗi lệnh exit 0; contracts hiện có 81 ca. Build/lint không thay thế E2E. Sau đó H4:

```powershell
Set-Location $Project
$A = "$Project\docs\handoff\vk-h4-20261216\A"
$B = "$Project\docs\handoff\vk-h4-20261216\B"
Get-FileHash "$Project\docs\handoff\vk-h4-20261216\VK_H4_A_DELIVERY.zip" -Algorithm SHA256
Get-FileHash "$Project\docs\handoff\vk-h4-20261216\VK_H4_B_DELIVERY.zip" -Algorithm SHA256
python "$A\validate_provisional.py" 'D:\Personal\Downloads\SE121_H4_INTAKE_20261216\source\SE121_REVIEW_DOC_LAP_20261208'
python "$B\recompute.py" $B
python "$B\recompute_extraction.py" $B
python "$Project\reports\verify_vk_h4_b_independent.py" $B
```

Kỳ vọng: hash A `A0B3242E...7629B1CC`, B `993A7A52...41F2D73EF`; `PROVISIONAL_STRUCTURE_OK`, `RECALC_OK 120 528 30`, `EXTRACTION_RECALC_ALL_OK 70`, `RAW_API_DB_INSPECTION_AGREEMENT 120`, `RANK_MISMATCH_COUNT 4`, `TIE_SCORE_GROUPS 0`. `GK-DATA-04` vẫn provisional cho đến khi có attestation độc lập; `GK-MATCH-04` vẫn cần FE cùng run H4.

Các test Playwright cần QA credentials qua biến môi trường; spec sẽ **SKIP** nếu thiếu. Mẫu nạp từ tệp QA private (không in mật khẩu) rồi chạy nhóm gọn:

```powershell
$Private = 'D:\Personal\Downloads\SE121_GK_15_TASKS_20261216'
$Qa = Get-Content 'D:\Personal\Downloads\SE121_GK_17_TASKS_RUN_20261216\pipeline_qa_private.json' -Raw | ConvertFrom-Json
$TenantB = Get-Content "$Private\tenant_b_private.json" -Raw | ConvertFrom-Json
$Pair = Get-Content "$Project\docs\handoff\gk-h4-provisional\pilot_backend_pair_raw.json" -Raw | ConvertFrom-Json
$Page = Get-Content "$Private\hr_pagination_private.json" -Raw | ConvertFrom-Json
$env:MIDCV_E2E_WEB_URL='http://localhost:3000'
$env:MIDCV_E2E_CANDIDATE_EMAIL=$Qa.candidate_email
$env:MIDCV_E2E_CANDIDATE_PASSWORD=$Qa.candidate_password
$env:MIDCV_E2E_CANDIDATE_B_EMAIL=$TenantB.candidate_email
$env:MIDCV_E2E_CANDIDATE_B_PASSWORD=$TenantB.candidate_password
$env:MIDCV_E2E_HR_A_EMAIL=$Qa.hr_email
$env:MIDCV_E2E_HR_A_PASSWORD=$Qa.hr_password
$env:MIDCV_E2E_HR_B_EMAIL=$TenantB.hr_email
$env:MIDCV_E2E_HR_B_PASSWORD=$TenantB.hr_password
$env:MIDCV_E2E_CV_ID=$Pair.cv_id
$env:MIDCV_E2E_HR_A_APPLICATION_ID=$Pair.application_id
$env:MIDCV_E2E_HR_A_JOB_ID=$Pair.job_id
$env:MIDCV_E2E_PAGINATION_JOB_ID=$Page.job_id
Set-Location "$Project\frontend"
npx playwright test e2e/gk-auth-reset-live.spec.ts e2e/gk-job-edit-filter-live.spec.ts e2e/gk-job-negative-live.spec.ts e2e/gk-hr-pagination-live.spec.ts e2e/gk-security-object-live.spec.ts e2e/gk-match-inspection-live.spec.ts e2e/gk-h4-fe-current-pilot-live.spec.ts --reporter=list
```

Tệp QA private có thể bị thay/xóa; kiểm `Test-Path` trước khi chạy. `gk-h4-fe-current-pilot-live.spec.ts` cần JD của pilot có `PGVECTOR_READY`; nếu JD trong `$Pair` không còn dữ liệu, tạo lại bằng `python "$Project\reports\run_gk_h4_backend_pair.py"` rồi nạp lại `$Pair`. Để kiểm `gk-1113-live-screen-matrix.spec.ts`, thêm `$env:MIDCV_E2E_FRESH_JOB_ID` là một JD published mà Candidate QA chưa Apply. Đọc số `passed/failed/skipped`, mở `frontend/test-results` khi FAIL. Admin report test cần thêm `MIDCV_E2E_ADMIN_EMAIL/PASSWORD` từ `.env` cục bộ; không chép giá trị vào báo cáo.

`GK-DATA-01/02/03`, `GK-DOC-01/02/03`, `GK-REL-01/02/03` cần đối chiếu file/review/manifest; CLI PASS không xác nhận nội dung người review. `GK-DEMO-01/02/03` cần thời lượng/video và thao tác live. `GK-AUTH-01` cần authorization provider thật do người dùng hoàn tất. Ghi `SKIP` hoặc `NOT_RUN` khi không có tiền điều kiện, không tự nâng DONE.

## 3. Bảng tick đủ 42 mã

| Ngày | Mã task | Cách xác nhận chính | Tự tick |
|---|---|---|---|
| 08 | `GK-FE-01` | Gate contracts/typecheck/lint/build | [ ] |
| 08 | `GK-AI-01` | C: trạng thái AI/entitlement trên FE | [ ] |
| 08 | `GK-AI-02` | C: polling/retry trên FE và contract | [ ] |
| 08 | `GK-DATA-01` | Manifest/source/ẩn danh | [ ] |
| 08 | `GK-DATA-02` | Guide nhãn + review hai người | [ ] |
| 09 | `GK-CV-01` | C: upload/review từng định dạng | [ ] |
| 09 | `GK-CV-02` | C: file lỗi + DB/storage orphan | [ ] |
| 09 | `GK-CV-03` | C: 9 vùng, 5 nhóm card | [ ] |
| 09 | `GK-CV-04` | C: save/reload/network | [ ] |
| 09 | `GK-CV-05` | C: confirm/version/immutable | [ ] |
| 09 | `GK-DATA-03` | Nhãn vòng đầu/unknown + review | [ ] |
| 10 | `GK-APPLY-01` | D: Quick Apply owner/version/stale | [ ] |
| 10 | `GK-APPLY-02` | D: double click/two tabs/duplicate | [ ] |
| 10 | `GK-APPLY-03` | D: history/withdraw/snapshot | [ ] |
| 10 | `GK-MATCH-01` | E: ranking/detail/report parity | [ ] |
| 10 | `GK-MATCH-02` | E: DTO/API fields/nullability | [ ] |
| 10 | `GK-E2E-01` | C→D→E: một browser journey hoàn chỉnh | [ ] |
| 11 | `GK-AUTH-01` | A · Reset tự động và OAuth thủ công (Gia Khang) | [x] |
| 11 | `GK-HR-01` | A: HR/company verify | [ ] |
| 11 | `GK-JOB-01` | B: JD CRUD/filter/expiry/apply block | [ ] |
| 11 | `GK-HR-02` | E: 101 đơn, phân trang/API/DB/FE | [ ] |
| 11 | `GK-HR-03` | E: decision/conflict/Candidate status | [ ] |
| 11 | `GK-MATCH-03` | E: GitHub evidence/5 gap | [ ] |
| 11 | `GK-DATA-04` | H4 A/attestation độc lập | [ ] |
| 12 | `GK-E2E-02` | Live bounded polling test | [ ] |
| 12 | `GK-E2E-03` | F: 4 nhóm IT/non-IT/OCR/GitHub | [ ] |
| 12 | `GK-E2E-04` | F: failure/recovery/session | [ ] |
| 12 | `GK-SEC-01` | F: role/tenant/direct URL/network | [ ] |
| 12 | `GK-UI-01` | F: 6 màn×3 viewport×4 trạng thái | [ ] |
| 12 | `GK-MATCH-04` | H4 B metric/API/DB + FE cùng run | [ ] |
| 13 | `GK-FE-02` | Gate FE revision cuối | [ ] |
| 13 | `GK-E2E-05` | F: hồi quy version/snapshot/rescore | [ ] |
| 13 | `GK-UI-02` | F: P1 audit/ảnh sau fix | [ ] |
| 13 | `GK-DEMO-01` | G: script + dry-run 8–12 phút | [ ] |
| 13 | `GK-DOC-01` | G: UC/flow/ảnh + VK review | [ ] |
| 13 | `GK-DOC-02` | G: SRS/M07/OPEN + VK review | [ ] |
| 14 | `GK-REL-01` | G: runbook/restore thật | [ ] |
| 14 | `GK-DEMO-02` | G: account mới, live demo | [ ] |
| 14 | `GK-DOC-03` | G: report/traceability/VK review | [ ] |
| 14 | `GK-DEMO-03` | G: video 8–12 phút/revision | [ ] |
| 14 | `GK-REL-02` | G: acceptance matrix/evidence | [ ] |
| 14 | `GK-REL-03` | G: ZIP/manifest/checksum/VK review | [ ] |

Sau khi bạn tick, đưa lại bảng expected/actual và ảnh/trace của ca FAIL hoặc còn nghi ngờ. Agent có thể đối chiếu, sửa trong scope GK và chạy lại đúng ca đó trước khi cập nhật trạng thái DONE.
