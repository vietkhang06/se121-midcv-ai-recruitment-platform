# SE121 / MidCV — Context thực hiện task của Việt Khang

**Owner:** Đoàn Việt Khang.  
**Thời gian mục tiêu:** 08–14/12/2026, giờ Việt Nam.  
**Ngày lập:** 08/12/2026. **Phiên bản context:** 1.0.  
**Nguồn:** checklist phân công phiên bản 1.3; giữ nguyên 45 nội dung công việc, dùng mã theo chức năng.  
**Repository:** `D:\UIT-2026_2027_HK1\DoAn1\26.11.2026\se121-midcv-ai-recruitment-platform`.  
**Mục đích:** context giao việc cho Việt Khang/người hỗ trợ Việt Khang; không tự bắt đầu triển khai, không mở rộng ownership sang Frontend/dataset chuẩn/report tổng của Gia Khang. Các ô chưa đánh dấu là kế hoạch, không phải trạng thái implementation hay kết quả nghiệm thu.

## 1. Danh sách tên task theo ngày mục tiêu

Mã chức năng là định danh ổn định; thứ tự làm theo ngày mục tiêu và dependency. Danh sách dưới chỉ tên; mục 5 có toàn bộ nội dung chi tiết. Ngày không ngăn chuẩn bị trước: gửi H0 ngay ngày 1, viết adapter từ schema thô, viết nháp report/runbook sớm. Task nhãn độc lập bắt đầu ngày 2 và hoàn tất ngày 4.

### 1.1. Ngày 08/12/2026 — Baseline, môi trường, provider và rescore (6 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-BASE-01 | Khóa baseline | 08/12 | P0 |
| VK-ENV-01 | Chạy dịch vụ | 08/12 | P0 |
| VK-PROVIDER-01 | Kiểm tra provider thật | 08/12 | P0 |
| VK-QA-01 | Chạy baseline Backend/Worker | 08/12 | P0 |
| VK-APPLY-01 | Sửa rescore | 08/12 | P0 |
| VK-APPLY-02 | Kiểm chứng rescore | 08/12 | P0 |

### 1.2. Ngày 09/12/2026 — JD validator, provenance và CV version (6 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-JD-01 | Grounding kỹ năng JD | 09/12 | P0 |
| VK-JD-02 | Required/Preferred | 09/12 | P0 |
| VK-JD-03 | Đơn vị kinh nghiệm | 09/12 | P0 |
| VK-JD-04 | Regression parser/provider | 09/12 | P0 |
| VK-CV-01 | Bảo vệ CV payload | 09/12 | P0 |
| VK-CV-02 | Bảo toàn CV version/file | 09/12 | P0 |

### 1.3. Ngày 10/12/2026 — Apply, snapshot, Pgvector, scoring và evaluator adapter (7 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-APPLY-03 | Eligibility và submit | 10/12 | P0 |
| VK-APPLY-04 | Snapshot/idempotency | 10/12 | P0 |
| VK-VECTOR-01 | Chứng minh vector | 10/12 | P0 |
| VK-MATCH-01 | Điểm và giải thích | 10/12 | P0 |
| VK-MATCH-02 | Repeatability | 10/12 | P0 |
| VK-MATCH-03 | Công bố scoring contract | 10/12 | P0 |
| VK-EVAL-01 | Evaluator adapter | 10/12 | P0 |

### 1.4. Ngày 11/12/2026 — GitHub, taxonomy, HR, gap và nhãn độc lập (7 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-GITHUB-01 | GitHub thật | 11/12 | P0 |
| VK-GITHUB-02 | Chính sách GitHub | 11/12 | P0 |
| VK-GITHUB-03 | Lỗi và chất lượng evidence | 11/12 | P0 |
| VK-TAX-01 | Taxonomy đa ngành | 11/12 | P0 |
| VK-HR-01 | HR API/decision | 11/12 | P0 |
| VK-GAP-01 | Skill gap/roadmap cơ bản | 11/12 | P0 |
| VK-DATA-01 | Nhãn độc lập | 11/12 | P0 |

### 1.5. Ngày 12/12/2026 — Evaluator thật, AI metrics và security (7 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-EVAL-02 | Hoàn tất evaluator thật | 12/12 | P0 |
| VK-EVAL-03 | Extraction metrics | 12/12 | P0 |
| VK-EVAL-04 | Ranking metrics | 12/12 | P0 |
| VK-EVAL-05 | Baseline comparison | 12/12 | P0 |
| VK-SEC-01 | API security | 12/12 | P0 |
| VK-SEC-02 | Session và Worker boundary | 12/12 | P0 |
| VK-EVAL-06 | Evaluation report | 12/12 | P0 |

### 1.6. Ngày 13/12/2026 — Hiệu năng, recovery, DB, gates và runbook (7 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-PERF-01 | Đo hiệu năng | 13/12 | P0 |
| VK-PERF-02 | Đồng thời | 13/12 | P0 |
| VK-RECOVERY-01 | Recovery và provider failure | 13/12 | P0 |
| VK-DB-01 | Migration | 13/12 | P1 (điều kiện bàn giao) |
| VK-DB-02 | Backup/restore | 13/12 | P1 (điều kiện bàn giao) |
| VK-QA-02 | Release gates | 13/12 | P0 |
| VK-OPS-01 | Runbook kỹ thuật | 13/12 | P0 |

### 1.7. Ngày 14/12/2026 — Tài liệu kỹ thuật, review chéo và release (5 task)

| Mã | Tên đầu task | Ngày mục tiêu | Ưu tiên |
|---|---|---|---|
| VK-DOC-01 | Chốt thiết kế kỹ thuật | 14/12 | P0 |
| VK-DOC-02 | Chốt chương đánh giá | 14/12 | P0 |
| VK-REL-01 | Kiểm tra chéo phần GK | 14/12 | P0 |
| VK-REL-02 | Chốt revision release | 14/12 | P0 |
| VK-REL-03 | Kiểm tra gói kỹ thuật | 14/12 | P0 |

### 1.8. Quy ước mã và phạm vi

Mã có dạng `VK-<CHỨC_NĂNG>-<STT_TRONG_NHÓM>`, ví dụ `VK-JD-01`, `VK-APPLY-01`, `VK-VECTOR-01`. Prefix không cho phép triển khai mọi chức năng của module; chỉ 45 task đã giao. Bảng mã cũ → mới ở mục 10; mã GK/H0–H7/AC giữ nguyên. Không đổi tên hoặc sửa nội dung evidence lịch sử: liên kết từ mã mới.

| Nhóm | Nội dung | Số task |
|---|---|---|
| `VK-BASE` | Baseline và tích hợp | 1 |
| `VK-ENV` | Môi trường dịch vụ | 1 |
| `VK-PROVIDER` | Chat/embedding provider | 1 |
| `VK-QA` | Backend/Worker quality gates | 2 |
| `VK-APPLY` | Rescore, eligibility và application snapshot | 4 |
| `VK-JD` | Grounding, priority, units và regression JD | 4 |
| `VK-CV` | Validation, provenance và CV versions | 2 |
| `VK-VECTOR` | Embedding/Pgvector | 1 |
| `VK-MATCH` | Điểm, giải thích và determinism | 3 |
| `VK-EVAL` | Evaluator, metrics và report | 6 |
| `VK-GITHUB` | GitHub public evidence | 3 |
| `VK-TAX` | Taxonomy đa ngành | 1 |
| `VK-HR` | HR API và decision | 1 |
| `VK-GAP` | Skill gap và roadmap cơ bản | 1 |
| `VK-DATA` | Nhãn độc lập | 1 |
| `VK-SEC` | API/session/Worker security | 2 |
| `VK-PERF` | Hiệu năng và đồng thời | 2 |
| `VK-RECOVERY` | Restart và lỗi provider | 1 |
| `VK-DB` | Migration và backup/restore | 2 |
| `VK-OPS` | Runbook kỹ thuật | 1 |
| `VK-DOC` | Thiết kế và chương đánh giá | 2 |
| `VK-REL` | Review chéo và release | 3 |

P0 là gate luồng lõi hoặc bằng chứng nghiệm thu; migration/restore theo P1 kế hoạch gốc vẫn là điều kiện bàn giao và phải xử lý nếu chặn core flow. Số task không thể quy đổi thành giờ công bằng nhau.

## 2. Quy tắc scope và ownership bắt buộc

### 2.1. Đọc nguồn sự thật và kiểm kê trước sửa

Trước mỗi lần bắt đầu/tiếp tục công việc repository, đọc `AGENTS.md` và sáu SSOT ở root dự án hiện tại:

1. `docs/CORE_PRODUCT_FLOW.md`.
2. `docs/DOMAIN_RULES.md`.
3. `docs/IMPLEMENTATION_STATUS.md`.
4. `docs/ACCEPTANCE_CRITERIA.md`.
5. `docs/API_CONTRACT.md`.
6. `docs/IMPLEMENTATION_PHASES.md`.

Kiểm tra đúng root/branch/revision đã bàn giao; không chuyển theo path cũ trong docs. Đọc callers/tests/config/export contract liên quan trước sửa. Giữ nguyên working tree pre-existing; không reset/clean/stash/checkout chéo hoặc commit thay đổi của GK.

Nếu cần thay kiến trúc/nghiệp vụ trái SSOT: ghi xung đột, xin người dùng xác nhận, cập nhật `DECISION_LOG.md` trước chỉnh code. VK có ownership ghi SSOT không có nghĩa có quyền tự quyết policy mới. Nếu thiếu file/runtime/credentials, ghi blocker và tiếp tục task độc lập.

### 2.2. VK được sửa gì?

| Phạm vi | Quyền VK | Ranh giới |
|---|---|---|
| `backend/**` | API/services/repositories/DTO/security/scoring/dispatch và tests trong 45 task | Không tạo interview/payroll/payment feature mới; không đổi formula/package policy trái SSOT |
| `ai-worker/**` code/tests | Extraction/OCR/provider/JD/CV validation/taxonomy/embedding/gap integration theo task | Ngoại lệ dataset/canonical labels thuộc GK; không sửa data chuẩn để khớp model |
| `eval_runner.py`, adapter/metrics, machine outputs | Triển khai evaluator thật, baselines/experiments và reports | Không làm ranker giả rồi nhận là production metric; không sửa labels/test set sau nhìn kết quả |
| Server config/Compose/scripts/CI | Backend/Worker/env, migration/backup/runtime/gates trong task | GK sở hữu FE package/config/source; workflow chung nhận FE commands từ GK |
| SSOT/DECISION_LOG/README/runbook kỹ thuật | VK ghi/hợp nhất theo quyết định đã chốt | Không ghi DONE/VERIFIED từ source hoặc mock; không thay scope để kịp deadline |
| Technical chapters/ERD/API/scoring/eval report | VK viết nội dung nguồn và gửi GK tổng hợp | Bản báo cáo tổng/SRS/UC chuẩn do GK ghi |
| `labels_vk`, raw logs/CSV server, release manifest | VK ghi riêng, versions/hash rõ | Canonical data/split/hash, acceptance matrix, evidence ZIP/video thuộc GK |
| Runtime DB/provider/Worker | Vận hành môi trường test đã được cấp, test failure/restart/restore theo slot | Không thao tác phá dữ liệu chính hoặc gián đoạn run GK; không tự publish/push/deploy |

Quyền sửa tối đa vẫn phải gắn mã task; không refactor toàn repo hoặc sửa file ngoài vấn đề liên quan. Dùng helper/pattern hiện có, giữ validation/error handling và kiểm thử rủi ro thực tế.

### 2.3. Ngoài scope VK — chỉ đọc/review/bàn giao

- `frontend/src/**` gồm UI/styles/routes/types/API client; `frontend/tests/**`, `frontend/e2e/**`, Playwright config và FE package/lockfile.
- Dataset nguồn, `dataset.json`/`ranking_dataset.json` được giao GK, manifest, canonical labels, split/hash. Chỉ gửi file nhãn VK riêng và yêu cầu schema cho GK.
- Bản UC/UI/user guide/SRS/báo cáo tổng, ảnh/video, acceptance matrix và evidence ZIP do GK sở hữu. VK cung cấp technical source và findings, không đồng thời chỉnh file tổng.
- Tự mở payment/chat/LinkedIn/HRM/interview pipeline/roadmap nâng cao hoặc redesign Frontend; scope không tăng khi gặp bug ngoài luồng bắt buộc.
- Merge/push/deploy/publish ngoài authorization riêng. Release task cho phép chuẩn bị candidate/manifest và thao tác được giao cụ thể, không tự cấp quyền phát hành ra ngoài.

Khi phát hiện UI sai: gửi GK task/IDs/expected/actual/contract/raw response, không sửa Frontend “tiện tay”. GK cần thêm DTO: VK kiểm nguồn dữ liệu, sửa Java DTO có contract diff; GK sửa client. Không vá server bằng dữ liệu fake để làm UI đầy đủ.

### 2.4. Invariants phải giữ

- Local extraction không gọi LLM hoặc tự thêm nội dung; structuring có schema/grounding, repair tối đa một lần, retry hữu hạn.
- File gốc và raw/source lineage bất biến; confirmed CV mới đủ matching; edit confirmed tạo draft/version mới, đơn cũ giữ pinned snapshots.
- Legacy consent không gate dispatch/rescore; preview tùy chọn. Eligibility/package/owner/tenant/withdrawn và snapshots vẫn bắt buộc; không chuyển entitlement lịch sử hoặc fake consent.
- CV/JD vector cùng model/dimension/hash đúng version; pending/fallback/final thể hiện đúng phương pháp, không nhận fallback là semantic hoàn chỉnh.
- Điểm do deterministic engine; fixed inputs/context cùng score, không dùng sensitive attributes. LLM chỉ giải thích/gợi ý; HR quyết định, audit đúng actor/time.
- GitHub public/OAuth/App, bằng chứng bổ trợ đúng source/confidence, thiếu GitHub không phạt mặc định; non-IT không áp dụng tùy tiện.
- Taxonomy không sinh ID giả, Top-K bounded; skill gap/roadmap neo JD, không tự thêm kỹ năng vào CV.
- Không ghi secrets/PII vào source/logs/evidence; không dựng metric/evidence/provider success; historical/mock/live phải gắn nhãn khác nhau.

## 3. Handoff và phụ thuộc với Gia Khang

VK có thể bàn giao đầu ra server trước review chéo cuối; không đợi UI PASS mới cấp API contract, không chờ tag cuối mới giao runbook candidate. Các đầu ra H dưới là gói của task hiện có, không task mới.

| Mốc | Hạn mục tiêu / người giao → người nhận | Nội dung phải bàn giao | Mở khóa |
|---|---|---|---|
| H0 — Contract khởi đầu | Ngày 1, VK → GK; nằm trong VK-BASE-01, VK-ENV-01 | Endpoint, fields/nullability, status/entitlement, errors, CV payload, API examples và revision; GK phản hồi từ GK-FE-01, GK-AI-01 | GK-AI-01, GK-AI-02 và chuẩn bị GK-CV-01, GK-CV-02, GK-CV-03, GK-CV-04, GK-CV-05, GK-APPLY-01, GK-APPLY-02, GK-APPLY-03, GK-MATCH-01, GK-MATCH-02 bằng fixture đúng contract |
| H1 — CV API dùng thật | Ngày 2, VK → GK; VK-JD-04, VK-CV-01, VK-CV-02 | Draft update/confirm/version đã kiểm tra, mẫu file/payload, provenance rules và known limitations | Live phần GK-CV-01, GK-CV-02, GK-CV-03, GK-CV-04, GK-CV-05; lỗi UI do GK, lỗi server do VK |
| H2 — Submit/rescore dùng thật | Ngày 3, VK → GK; VK-APPLY-02, VK-APPLY-03, VK-APPLY-04 | Eligibility, duplicate/stale/withdraw behavior, app/snapshot IDs và rescore result | Live GK-APPLY-01, GK-APPLY-02, GK-APPLY-03; không yêu cầu có điểm final mới test chống trùng |
| H3 — Ranking/score dùng thật | Ngày 3, VK → GK; VK-VECTOR-01, VK-MATCH-01, VK-MATCH-03 | DTO thật, sample pending/fallback/final, stored scores và app IDs | Live GK-AI-01, GK-AI-02, GK-MATCH-01, GK-MATCH-02, GK-E2E-01 |
| H4 — Dataset đầu vào/nhãn | GK-DATA-01, GK-DATA-02 gửi raw samples + schema từ ngày 1–2; VK/GK gán riêng; GK-DATA-04 khóa sau VK-DATA-01, ngày 4 | Raw IDs/schema/guide trước; canonical labels/split/hash sau hòa giải | VK-EVAL-01 được viết sớm từ schema; VK-EVAL-02, VK-EVAL-03, VK-EVAL-04, VK-EVAL-05 chỉ đo chính thức sau bản khóa |
| H5 — Tài khoản/HR/GitHub/gap | Ngày 4, VK → GK; VK-GITHUB-01, VK-GITHUB-02, VK-GITHUB-03, VK-TAX-01, VK-HR-01, VK-GAP-01 và Backend auth sẵn sàng | Accounts/quyền, real auth configuration, HR endpoints, repo/gap output và lỗi có thể tái hiện | Live GK-AUTH-01, GK-HR-01, GK-JOB-01, GK-HR-02, GK-HR-03, GK-MATCH-03 và nhóm ca tương ứng GK-E2E-03 |
| H6 — Bản tích hợp ổn định để nghiệm thu | Ngày 5–6, VK chốt cùng GK | Revision, config/model/policy/data versions, dịch vụ ổn định, slot test, danh sách lỗi | GK-E2E-03, GK-E2E-04, GK-SEC-01, GK-UI-01, GK-MATCH-04, GK-E2E-05, VK-PERF-01, VK-PERF-02, VK-RECOVERY-01, VK-DB-01, VK-DB-02, VK-QA-02 theo lịch môi trường mục 2.6 |
| H7 — Bản ứng viên release và tài liệu | Cuối ngày 6, VK + GK trao đổi | VK-OPS-01/runbook và draft VK-DOC-01, VK-DOC-02; GK-DEMO-01, GK-DOC-01, GK-DOC-02 và test/trace mới; nội dung report đã có nháp | VK-REL-01 và GK-REL-01, GK-DEMO-02 chạy trên candidate trước khi VK-REL-02 chốt release; GK-DEMO-03 video bản cuối sau sign-off |


**VK cần nhận từ GK:** H0 phản hồi field/status, payload editor và mẫu file từ GK-CV; GK-MATCH-02 field requests; raw samples/guide và canonical data qua H4; FE command/gates; E2E/negative/UI repro và test slots; draft user guide/report, acceptance matrix/video/index và ZIP cuối.

**Có thể làm độc lập:** server code/tests, provider probes trong env riêng, evaluator reader từ schema mẫu, labels_vk, draft docs/runbook. **Phải chờ để kết luận live:** H4 khóa trước metrics; pipeline runtime thật trước Pgvector/E2E; slots trước load/restart/restore; candidate stable trước cross-review; ZIP GK trước final package check.

Thứ tự gốc: H0 → H1/H2 → H3 → journey core → H5/H6 → H7 review chéo → release manifest → video/ZIP GK → VK kiểm gói cuối. Nhánh dữ liệu: GK raw/guide → labels_vk và labels_gk độc lập → hòa giải/GK khóa → evaluator đo engine thật. Không tạo vòng đợi “VK DONE mới GK test, GK PASS mới VK bàn giao”.

## 4. Quy trình thực hiện, môi trường và blocker

### 4.1. Mỗi task

1. Chọn task, rà SSOT/callers/tests/contract, ghi files dự kiến và dependency.
2. Tách phần server làm ngay khỏi phần chờ GK/runtime; sửa nhỏ đủ root cause trong scope.
3. Kiểm tra có ý nghĩa cho parser/security/money/concurrency/data integrity; fixture không thay integration thật.
4. Live run đúng môi trường/slot/IDs; lưu expected/actual, timestamp, command/API status/exit code và revision.
5. Bàn giao contract/response/known issues cho GK; tiếp nhận UI validation và review chéo.
6. Đóng task khi đủ acceptance/evidence; thiếu dependency ghi BLOCKED, không giả kết quả hoặc lấn ownership.

### 4.2. Không giẫm môi trường

- Dùng checkout VK riêng; integration chỉ nhận diff có phạm vi/owner rõ, không commit nhầm file GK.
- Acceptance browser, evaluation và load/recovery dùng stack/DB/storage riêng hoặc slots tuần tự. Không migrate/reseed/restart/đổi model trong run GK.
- Accounts/jobs/app IDs namespace `VK_EVAL_<run>`/`VK_LOAD_<run>`; không đóng JD/rút đơn/đình chỉ account của run GK. Fault UI+server có kịch bản chung riêng.
- Benchmark cố định data/model/policy/context, không có request/browser writes ngoài kiểm soát. Chia quota provider/OCR/embedding; phân biệt429 chủ đích với nhiễu tải.
- Migration/restore trên disposable DB/bản sao, kiểm target trước thao tác; không reset DB chính. Backup tạo được phải thử restore và đối chiếu content/checksum.
- Logs/CSV server và labels_vk ghi thư mục riêng; raw outputs không sửa tay. GK copy khi đóng ZIP; VK giữ một release manifest chuẩn.
- Update sau freeze chỉ fix acceptance bug, giữ revision history và rerun checks/metrics ảnh hưởng; không thay policy/data rồi dùng lại evidence cũ.

### 4.3. Mẫu bàn giao/blocker

```text
Task VK / task GK liên quan:
Người cần nhận: Gia Khang / dependency bên ngoài
Revision/environment/time/run IDs:
Endpoint + method + status / command + exit:
Expected / Actual:
Request/response/contract diff đã che secrets:
App/CV/version/job/snapshot IDs:
Evidence path:
Phần VK đã xong / phần chờ:
Yêu cầu cụ thể và điều kiện mở khóa:
Task VK độc lập sẽ làm tiếp:
```

Thiếu UI/client mapping thì giao GK; thiếu canonical data thì yêu cầu GK cấp version đúng, không tự sửa. Xung đột nghiệp vụ/kiến trúc thì xin xác nhận người dùng theo AGENTS; không phải mọi lỗi runtime đều cần đổi kiến trúc.

## 5. Nội dung chi tiết theo ngày mục tiêu

Mỗi task giữ nội dung gốc từ checklist, bổ sung steps/dependencies/scope/evidence. Đọc cả quy tắc scope ở mục 2 trước thực hiện; một task nhắc Frontend không chuyển ownership Frontend cho VK.

### 5.1. Ngày 08/12/2026 — Baseline, môi trường, provider và rescore

#### VK-BASE-01 — Khóa baseline

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Ghi branch/commit, working tree, dependency versions; phân loại thay đổi tồn tại trước, không ghi đè. Chốt nhánh/bản tích hợp, vị trí lưu evidence và người xử lý mỗi blocker.

**Đầu vào / phụ thuộc:** Độc lập đầu ngày; cần biết checkout chính xác và thay đổi tồn tại trước.

**Phạm vi file / đầu ra:** Working tree, baseline manifest, nhánh/revision tích hợp; không sửa phần Frontend đang làm của GK.

**Các bước cần thực hiện:**

- [ ] Kiểm kê branch/HEAD/status/dependency versions và các thay đổi pre-existing; thống nhất file ownership.
- [ ] Chốt môi trường acceptance/evaluation, namespace accounts, slots và nơi logs; bàn giao H0 bằng contract hiện hành ngay ngày 1.
- [ ] Cập nhật blocker/owner; tích hợp chỉ phạm vi đã review, không reset/clean/stash thay đổi người khác.

**Kiểm chứng / điều kiện hoàn thành:** Baseline manifest + H0 fields/status/errors/examples/revision, danh sách blocker có owner; không chờ Backend sửa xong mới gửi contract.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-ENV-01 — Chạy dịch vụ

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Khởi động PostgreSQL/Pgvector, Backend, Worker; kiểm tra health, DB connection, migration, storage và kết nối Backend–Worker. Chuẩn bị tài khoản Candidate, hai tenant HR và Admin dùng đúng quyền.

**Đầu vào / phụ thuộc:** VK-BASE-01; credentials/runtime và DB dùng để kiểm chứng.

**Phạm vi file / đầu ra:** Backend/Worker/DB/Pgvector/storage và config server thuộc VK.

**Các bước cần thực hiện:**

- [ ] Kiểm health, migrations, extension Pgvector, storage và Backend–Worker connection.
- [ ] Chuẩn bị account Candidate, hai HR tenants và Admin test bằng quy trình/cấu hình seed hợp lệ; ghi nguồn/quyền rõ.
- [ ] Bàn giao endpoint/accounts cho GK; không publish cổng Worker/secret hoặc restart khi GK đang có run.

**Kiểm chứng / điều kiện hoàn thành:** Health/migration/connectivity logs và run config không secrets; chưa chứng minh toàn trình chỉ từ health.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-PROVIDER-01 — Kiểm tra provider thật

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Chat trả JSON theo schema; embedding đúng model và 1024 chiều, không NaN/Infinity/vector rỗng. Ghi model, endpoint đã che thông tin nhạy cảm và correlation ID; không ghi key/token.

**Đầu vào / phụ thuộc:** VK-ENV-01 và credentials đã được cấp; không lấy key từ Frontend.

**Phạm vi file / đầu ra:** Provider client/config server, embedding validation và logs VK.

**Các bước cần thực hiện:**

- [ ] Gọi chat thật kiểm JSON/schema; gọi embedding thật kiểm model/dimension1024, finite/nonempty và metadata.
- [ ] Ghi endpoint/model/version/correlation ID; che Authorization/key/PII.
- [ ] Kiểm chính sách fail-fast/retry phù hợp config, phân biệt test fixture và real provider.

**Kiểm chứng / điều kiện hoàn thành:** Sanitized real responses + config manifest; provider unavailable là BLOCKED, không giả output.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-QA-01 — Chạy baseline Backend/Worker

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Thu log test thật, số pass/fail/error/skip; chạy module boundary gate. Tách lỗi nghiệp vụ, nợ test cũ và dependency/config; không coi ngưỡng ratchet là release sạch.

**Đầu vào / phụ thuộc:** VK-ENV-01 cho integration; offline checks có thể bắt đầu từ VK-BASE-01.

**Phạm vi file / đầu ra:** Backend/Worker tests, scripts/boundary gates và server evidence.

**Các bước cần thực hiện:**

- [ ] Chạy baseline unit/integration phù hợp, ghi số tests/failures/errors/skips và raw exits.
- [ ] Chạy module boundary, phân tích repository access/cycles và nợ cũ; không quy lỗi cho commit chưa xác minh.
- [ ] Lập danh sách remediation theo root cause và scope; không nới ratchet/giảm assertion để báo sạch.

**Kiểm chứng / điều kiện hoàn thành:** Full baseline logs + inventory lỗi; phân biệt mock/offline/real DB/provider và chưa chạy.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-APPLY-01 — Sửa rescore

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Rà caller của `ApplicationAiDispatch.requestRescore`; bỏ consent lịch sử khỏi điều kiện AI. Giữ eligibility snapshot, tenant/ownership, trạng thái rút đơn, snapshot hợp lệ và chống dispatch trùng.

**Đầu vào / phụ thuộc:** VK-BASE-01/source; không cần đợi UI GK sửa để bắt đầu.

**Phạm vi file / đầu ra:** ApplicationAiDispatch.requestRescore, callers và Java server tests.

**Các bước cần thực hiện:**

- [ ] Rà toàn callers/query và eligibility snapshot trước sửa.
- [ ] Loại legacy consent khỏi gate rescore; giữ owner/tenant/withdrawn/package/snapshot/lease/idempotency.
- [ ] Thêm regression của điều kiện hợp lệ/bị chặn, bàn giao status/error contract cho GK-AI-01/02.

**Kiểm chứng / điều kiện hoàn thành:** Diff server + focused tests; không sửa consent lịch sử hoặc transfer package snapshot để lách điều kiện.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-APPLY-02 — Kiểm chứng rescore

**Owner:** Việt Khang. **Ngày mục tiêu:** 08/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Chạy omitted/false/true legacy consent trên PostgreSQL; thử bấm lại khi đang xử lý, đơn rút, sai tenant, thiếu snapshot và không đủ quyền. Ghi job/application ID và trạng thái queue.

**Đầu vào / phụ thuộc:** VK-APPLY-01, VK-ENV-01; GK thử nút rescore riêng sau H2.

**Phạm vi file / đầu ra:** PostgreSQL/API rescore regression, queue/lease evidence; không browser test source.

**Các bước cần thực hiện:**

- [ ] Thử omitted/false/true consent và quyền hợp lệ trên PostgreSQL.
- [ ] Thử repeat/inflight job, withdrawn, sai tenant, snapshot thiếu, không đủ quyền.
- [ ] Đếm queue/job/application IDs và transition; gửi H2 rescore portion cho GK.

**Kiểm chứng / điều kiện hoàn thành:** SQL/API assertions chứng minh enqueue đúng/idempotent; UI acceptance do GK cung cấp thêm.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.2. Ngày 09/12/2026 — JD validator, provenance và CV version

#### VK-JD-01 — Grounding kỹ năng JD

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Quote phải xuất hiện trong nguồn và hỗ trợ chính kỹ năng được gán. Chặn Kubernetes với quote chỉ có Java; kiểm tra boundary/alias và không tạo snippet giả.

**Đầu vào / phụ thuộc:** Raw JD samples có thể tự tạo; không phụ thuộc labels cuối.

**Phạm vi file / đầu ra:** ai-worker/app/services/jd_parser.py, server schemas/callers/tests liên quan.

**Các bước cần thực hiện:**

- [ ] Kiểm quote nằm trong JD và quote hỗ trợ đúng skill, không chỉ bất kỳ quote nào.
- [ ] Chặn Kubernetes với quote chỉ Java; rà alias/boundary và cách phục hồi quote.
- [ ] Giữ unknown khi thiếu nguồn; không tạo bằng chứng hoặc taxonomy ID mới từ model.

**Kiểm chứng / điều kiện hoàn thành:** Focused unsupported-skill tests + API output; probe validator không phải thống kê lỗi LLM thật.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-JD-02 — Required/Preferred

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kiểm tra ngữ cảnh/heading nguồn thay vì chỉ tin mảng model. Docker dưới Preferred không thành Required; câu phủ định/mơ hồ giữ trạng thái phù hợp. Kiểm tra cả đường worker và JD version đang dùng.

**Đầu vào / phụ thuộc:** VK-JD-01 có grounding cơ bản; xử lý cùng regression JD.

**Phạm vi file / đầu ra:** JD parser/type assignment và đường JD worker/Java đang dùng.

**Các bước cần thực hiện:**

- [ ] Trace cả endpoint extraction/draft và JD version Java, không giả định mọi flow cùng parser.
- [ ] Gán Required/Preferred theo context nguồn, heading và phủ định; Docker Preferred không nâng Required.
- [ ] Kiểm duplicate/ambiguous requirement và evidence/source type; không tự đặt mandatory từ unknown.

**Kiểm chứng / điều kiện hoàn thành:** Việt/Anh/negative/non-IT cases + per-route regression; contract không đổi âm thầm.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-JD-03 — Đơn vị kinh nghiệm

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Phân biệt tháng/năm và khoảng giá trị; 6 tháng không thành 6 năm. Đối chiếu schema hiện hành trước khi biểu diễn phần năm/tháng; thiếu bằng chứng không tạo yêu cầu kinh nghiệm giả.

**Đầu vào / phụ thuộc:** Grounding source và schema hiện hành; thay contract phải bàn giao H0 diff.

**Phạm vi file / đầu ra:** JD experience validator, schema/unit normalization và server tests.

**Các bước cần thực hiện:**

- [ ] Phân biệt tháng/năm và giá trị khoảng/unknown; 6 tháng không ra 6 năm.
- [ ] Kiểm schema có biểu diễn fractional years/months không; giữ đúng nghĩa theo contract, không tự đổi field.
- [ ] Thử bool/string/out-of-range và quote không hỗ trợ số; không invent gate kinh nghiệm.

**Kiểm chứng / điều kiện hoàn thành:** Unit/API numeric cases với expected đơn vị; schema/representation change trái SSOT cần xác nhận trước.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-JD-04 — Regression parser/provider

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Có ba lỗi đã tái hiện, Việt/Anh, non-IT, thiếu dữ liệu, phủ định và sai schema. Kiểm tra JSON repair tối đa một lần; 400/401/403/404 fail-fast, timeout/429/5xx retry hữu hạn.

**Đầu vào / phụ thuộc:** VK-JD-01, VK-JD-02, VK-JD-03; provider client hiện hành và VK-PROVIDER-01 cho live.

**Phạm vi file / đầu ra:** JD/provider regression suites và H1 payload compatibility; không editor Frontend.

**Các bước cần thực hiện:**

- [ ] Gom ba lỗi gốc và Việt/Anh/non-IT/thiếu/phủ định/sai schema.
- [ ] Kiểm JSON repair tối đa một lần, lỗi config/auth fail-fast và transient retry hữu hạn.
- [ ] Kiểm API thực trên routes đang dùng, bàn giao known limitations/status/errors cho GK.

**Kiểm chứng / điều kiện hoàn thành:** Regression logs + provider/route outputs có nhãn mock/live; không thay JSON lỗi thành thành công giả.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-CV-01 — Bảo vệ CV payload

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kiểm soát `structured_json`, whitelist phần trình bày cần giữ cho builder; skills/education/schema/origin phải qua validation và provenance server. Thử payload ghi đè, đảm bảo chỉnh sửa hợp lệ vẫn lưu được.

**Đầu vào / phụ thuộc:** H0 và payload editor thực tế từ GK-CV-03; có thể bắt đầu bằng source hiện hành.

**Phạm vi file / đầu ra:** CVService, UpdateCVDraftRequest, server validation/provenance/tests.

**Các bước cần thực hiện:**

- [ ] Rà putAll structured_json/callers; liệt kê fields server quản lý và phần trình bày builder cần giữ.
- [ ] Whitelist/normalize dữ liệu qua cùng validation; không cho schema/origin/skills/education bypass.
- [ ] Thử malicious/valid payload, giữ khả năng sửa CV hợp lệ; bàn giao H1 cho GK.

**Kiểm chứng / điều kiện hoàn thành:** API before/after/provenance regressions; không tự sửa editor GK để né payload bug.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-CV-02 — Bảo toàn CV version/file

**Owner:** Việt Khang. **Ngày mục tiêu:** 09/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Confirmed→edit tạo draft mới; kiểm tra mapping `cv_version_source_pages` với CV nhiều ảnh. Đối chiếu SHA-256 file gốc, raw text và version cũ trước/sau; kiểm tra guard khi extraction còn chạy hoặc có cập nhật đồng thời.

**Đầu vào / phụ thuộc:** VK-CV-01, DB/storage; source CV ảnh nhiều trang do GK-CV-01 cung cấp hoặc fixture thật.

**Phạm vi file / đầu ra:** CVService/CVImageSetService, CV version/source-page mappings, storage checks.

**Các bước cần thực hiện:**

- [ ] Confirm→edit tạo draft version mới, bảo toàn version cũ/raw text.
- [ ] Kiểm cv_version_source_pages mapping khi fork; confirm/apply dùng đúng trang nguồn.
- [ ] So SHA-256 file gốc trước/sau, guard extraction đang chạy/concurrent update; chỉ additive migration nếu cần.

**Kiểm chứng / điều kiện hoàn thành:** Version/mapping/checksum/API/SQL evidence; H1 đáp ứng GK-CV-01…05.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.3. Ngày 10/12/2026 — Apply, snapshot, Pgvector, scoring và evaluator adapter

#### VK-APPLY-03 — Eligibility và submit

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** JD đủ quyền AI tự xếp queue khi apply dù không preview; omitted/false/true consent không thay điều kiện. JD không đủ quyền vẫn nhận đơn nhưng không gọi matching/tạo điểm. Kiểm tra CV confirmed, deadline và posting status.

**Đầu vào / phụ thuộc:** VK-ENV-01, CV confirmed/H1; rule consent đã chốt.

**Phạm vi file / đầu ra:** ApplicationService eligibility/submit/dispatch checks và server tests.

**Các bước cần thực hiện:**

- [ ] Eligible JD tự queue sau apply không cần preview; omitted/false/true cùng eligibility.
- [ ] Ineligible JD nhận đơn không MATCH/score và preview không vượt quyền.
- [ ] Giữ owner/CONFIRMED/deadline/posting/withdrawal checks; không cấp package giả.

**Kiểm chứng / điều kiện hoàn thành:** API/DB tests hai loại JD + consent matrix; H2 submit contract và cases cho GK-APPLY.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-APPLY-04 — Snapshot/idempotency

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Ghim đúng CV version/JD revision/policy/eligibility; application và ý định dispatch được lưu an toàn. Double-click/retry/two-tab không tạo đơn trùng; stale expected revision trả conflict trước khi lưu; sửa CV/JD không đổi đơn cũ.

**Đầu vào / phụ thuộc:** VK-CV-02, VK-APPLY-03; có thể viết tests từ source trước live.

**Phạm vi file / đầu ra:** Application transaction/snapshot/durable dispatch/revision guard.

**Các bước cần thực hiện:**

- [ ] Pin CV version/JD revision/policy/eligibility; lưu application và dispatch intent an toàn.
- [ ] Double-click/retry/two-tab, stale expected revision, concurrent requests không tạo duplicate hoặc partial snapshot.
- [ ] Edit CV/JD sau apply không đổi đơn cũ; bàn giao IDs và duplicate/conflict response H2.

**Kiểm chứng / điều kiện hoàn thành:** PostgreSQL transactional/concurrency assertions + snapshots before/after; không dựa client disable button để bảo đảm idempotency.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-VECTOR-01 — Chứng minh vector

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kiểm tra model/dimension/content hash/state cả CV và JD; persisted vector thật, cosine Pgvector và `PGVECTOR_READY`. Thiếu vector/model lệch có trạng thái thật; không gọi fallback là semantic hoàn chỉnh.

**Đầu vào / phụ thuộc:** VK-PROVIDER-01, VK-CV-02, VK-APPLY-03, VK-APPLY-04 cho app thật; cố định model/provider configuration.

**Phạm vi file / đầu ra:** VersionedEmbeddingLifecycle, PgvectorCosineSimilarity, embedding_service và vector metadata.

**Các bước cần thực hiện:**

- [ ] Sinh/lưu vector CV/JD đúng content hash/version/model/dimension.
- [ ] Thực thi cosine Pgvector thật và persist PGVECTOR_READY; kiểm mismatch/pending/error/fallback.
- [ ] Đối chiếu API/SQL và H3 examples; không dùng string similarity hoặc fallback làm bằng chứng semantic hoàn chỉnh.

**Kiểm chứng / điều kiện hoàn thành:** Real vector metadata/query/results gắn snapshot; không chỉ kiểm vector shape với mock.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-MATCH-01 — Điểm và giải thích

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** HR/Candidate/DB đọc cùng kết quả đúng snapshot; tổng đóng góp khớp overall. Kiểm tra kinh nghiệm không cộng trùng khoảng thời gian, thiếu dữ liệu có quy tắc rõ, không dùng thuộc tính nhạy cảm; giải thích bám breakdown/reason codes/evidence.

**Đầu vào / phụ thuộc:** VK-VECTOR-01 + snapshots; GK-MATCH-02 gửi yêu cầu field từ H0, không là blocker khởi động engine.

**Phạm vi file / đầu ra:** MatchingEngineService, policy/breakdown, ranking DTO/service và server explanation contract.

**Các bước cần thực hiện:**

- [ ] Đối chiếu stored score HR/Candidate/DB, total contributions/weights và thiếu data theo rule.
- [ ] Rà kinh nghiệm non-overlap và sensitive attributes; explanation chỉ nhận score/reasons/evidence, không can thiệp điểm.
- [ ] Sửa Java DTO field có nguồn snapshot đúng, gửi H3 diff/examples cho GK; không sửa Frontend mapping.

**Kiểm chứng / điều kiện hoàn thành:** Golden-score/API/SQL/evidence checks + H3 nullable fields; UI presentation do GK kiểm.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-MATCH-02 — Repeatability

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Khóa structured inputs, vector, policy, engine version, GitHub snapshot và time context; chạy 100 lần; lưu từng kết quả. Không gọi lại LLM ngẫu nhiên rồi xem là cùng input.

**Đầu vào / phụ thuộc:** VK-VECTOR-01, VK-MATCH-01, VK-MATCH-03; fixed normalized inputs, vectors, policy, engine/GitHub/time context.

**Phạm vi file / đầu ra:** Deterministic engine repeatability harness và raw result logs.

**Các bước cần thực hiện:**

- [ ] Đóng input manifest; không gọi lại LLM/refresh evidence giữa lượt.
- [ ] Chạy 100 lượt, lưu điểm và breakdown từng lượt.
- [ ] Nếu lệch, truy nondeterministic source và chạy lại cùng manifest sau fix; không làm tròn để giấu sai khác.

**Kiểm chứng / điều kiện hoàn thành:** 100-run CSV/raw results và fixed input versions; chỉ kết luận trên context đã khóa.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-MATCH-03 — Công bố scoring contract

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Ghi công thức/version/policy của application; đối chiếu Required/Preferred và GitHub weight có điều kiện. Nếu demo direct screening, ghi riêng `Scoring`/`midcv-score-v1`; không ép hai flow bằng điểm hoặc tự đổi công thức.

**Đầu vào / phụ thuộc:** Rà MatchingEngineService/JobMatchingPolicy/Scoring/PipelineWorker; không đổi công thức mới.

**Phạm vi file / đầu ra:** Scoring/policy specification và technical contract VK.

**Các bước cần thực hiện:**

- [ ] Ghi Required/Preferred/core/semantic/GitHub weights và condition từ policy snapshot.
- [ ] Phân biệt application v2.x với direct screening midcv-score-v1; giữ version/method riêng nếu demo cả hai.
- [ ] Chốt engine benchmark chính và examples; gửi GK H3 để UI không hứa hai flow bằng điểm.

**Kiểm chứng / điều kiện hoàn thành:** Versioned formula/policy description có source references; thay kiến trúc/trọng số cần quyết định theo AGENTS.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-EVAL-01 — Evaluator adapter

**Owner:** Việt Khang. **Ngày mục tiêu:** 10/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Bắt đầu thay ranker mô phỏng bằng đầu vào/đầu ra backend thật. Lưu application/job/CV snapshot IDs, score, rank, evidence và engine version; polling có timeout và ghi lỗi từng case.

**Đầu vào / phụ thuộc:** H4 raw IDs/schema/guide từ GK-DATA-01/02; H3 để chạy app results.

**Phạm vi file / đầu ra:** eval_runner.py, adapter/API reader, output schema; không canonical dataset files.

**Các bước cần thực hiện:**

- [ ] Viết adapter gọi application engine/backend, bounded polling và lỗi per-case.
- [ ] Lưu app/CV/JD/snapshot/method/score/rank/evidence và engine/model/data versions.
- [ ] Kiểm reader schema với GK trước đổi; dùng dữ liệu nhỏ để debug, không gọi đó là benchmark final.

**Kiểm chứng / điều kiện hoàn thành:** Adapter raw samples + schema contract; đo chính thức sau H4 khóa.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.4. Ngày 11/12/2026 — GitHub, taxonomy, HR, gap và nhãn độc lập

#### VK-GITHUB-01 — GitHub thật

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Xác thực bằng OAuth/App, kiểm tra ownership liên kết; thu public repository/language/topics/activity và những signals thực sự có implementation. Ghi repo URL, fetched/pushed time và confidence; không yêu cầu PAT trong sản phẩm.

**Đầu vào / phụ thuộc:** VK-ENV-01/provider auth config; user authorization nếu cần; accounts riêng cho test.

**Phạm vi file / đầu ra:** GitHub OAuth/App linkage, ApplicationGithubEvidenceService, public collectors/tests.

**Các bước cần thực hiện:**

- [ ] Kiểm ownership provider linkage, public-only scope và repo thật.
- [ ] Thu signals implementation thực có, source URLs/time/confidence; không dùng PAT trong sản phẩm.
- [ ] Bàn giao H5 evidence contract mẫu cho GK-MATCH-03; không tự sửa UI connection.

**Kiểm chứng / điều kiện hoàn thành:** Real repo/API/linkage evidence đã che secrets; start/redirect không đủ full OAuth acceptance.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-GITHUB-02 — Chính sách GitHub

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Chạy IT có GitHub, IT không GitHub, non-IT; không áp dụng GitHub cho ngành không phù hợp, không đưa điểm 0 bổ trợ thành hình phạt thiếu dữ liệu. Kiểm tra giới hạn trọng số theo policy đã lưu.

**Đầu vào / phụ thuộc:** VK-MATCH-03, VK-GITHUB-01; IT/no-GitHub/non-IT datasets.

**Phạm vi file / đầu ra:** GitHub applicability, matching policy weights/snapshot và tests.

**Các bước cần thực hiện:**

- [ ] Chạy ba nhóm eligibility với cùng contract nguồn dữ liệu.
- [ ] Không GitHub/inapplicable đưa weight về rule hợp lệ, không phạt mặc định0.
- [ ] Đối chiếu core/GitHub contributions và policy snapshot, không tự đổi production weights.

**Kiểm chứng / điều kiện hoàn thành:** Three-case score/evidence comparison; claim chỉ trong scope đã thực thi.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-GITHUB-03 — Lỗi và chất lượng evidence

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Thử timeout/429/không có repo; fallback và retry hữu hạn, không truy private. Không gọi VERIFIED chỉ vì URL hợp lệ; claim công nghệ/commit phải có dữ liệu thu thập tương ứng.

**Đầu vào / phụ thuộc:** VK-GITHUB-01, VK-GITHUB-02 và fault-test slot; không làm gián đoạn E2E GK.

**Phạm vi file / đầu ra:** GitHub failure/retry/evidence validation và integration tests.

**Các bước cần thực hiện:**

- [ ] Thử timeout/rate-limit/không repo/thiếu nguồn theo cơ chế bounded retry.
- [ ] Không VERIFIED từ URL đơn thuần; commit/tech claims phải có dữ liệu thu thập.
- [ ] Giữ public scope, recency/confidence và trạng thái unavailable rõ; gửi GK error examples.

**Kiểm chứng / điều kiện hoàn thành:** Negative/failure API matrix + sanitized evidence snapshots; không bịa private/commit signals.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-TAX-01 — Taxonomy đa ngành

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Đối chiếu canonical/alias Việt–Anh backend/worker; kiểm tra exact→alias→fuzzy→semantic theo AC với 50+ skill samples. Giữ unknown khi không map được, không sinh ID giả; không ghi SEMANTIC cho similarity chuỗi. Top-K LLM theo đúng contract/AC đã chốt, không gửi toàn catalog.

**Đầu vào / phụ thuộc:** Raw IT/Marketing/Finance skills và AC; không thay dataset labels của GK.

**Phạm vi file / đầu ra:** TaxonomyService và taxonomy_normalizer, aliases/catalog alignment/retrieval/tests.

**Các bước cần thực hiện:**

- [ ] Trace exact/alias/fuzzy/semantic path, đối chiếu canonical IDs backend/worker.
- [ ] Kiểm 50+ skill Việt/Anh/non-IT, unknown/ambiguous và Top-K bounds theo AC.
- [ ] Nhãn method phải đúng thuật toán, LLM chỉ chọn ID giới hạn; xung đột Top-K giữa docs phải ghi nhận để chốt, không tự chọn tiện.

**Kiểm chứng / điều kiện hoàn thành:** Normalization cases/method/evidence và autocomplete server behavior; UI chips do GK.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-HR-01 — HR API/decision

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kiểm tra company verification, create/update/publish/close, tenant ownership, eligibility và transition. Shortlist/reject do HR, audit đúng actor/time; concurrent decision có conflict thay vì âm thầm ghi đè.

**Đầu vào / phụ thuộc:** VK-ENV-01, VK-APPLY-03, VK-APPLY-04 và auth runtime; GK-HR/JOB cung cấp repro/client needs.

**Phạm vi file / đầu ra:** Company/job/application server APIs, tenant guard, decision transitions/audit.

**Các bước cần thực hiện:**

- [ ] Kiểm HR pending/verified/suspended và publication/close constraints.
- [ ] Owner/tenant/eligibility, salary/deadline validation và persisted JD revision đúng.
- [ ] Concurrent shortlist/reject có expected-state conflict, audit actor/time; không auto-reject score.

**Kiểm chứng / điều kiện hoàn thành:** Real DB/API permission/transition/audit matrix + H5; auth/company/job bugs trong luồng này thuộc VK, không tạo HRM/interview feature mới.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-GAP-01 — Skill gap/roadmap cơ bản

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Năm nhóm MET/MISSING_MANDATORY/MISSING_PREFERRED/RELATED_TO_LEARN/EVIDENCE_MISSING gắn đúng JD/snapshot. Gợi ý bám gap, lỗi provider có trạng thái; không ghi kỹ năng gợi ý vào hồ sơ, không để LLM sửa score.

**Đầu vào / phụ thuộc:** VK-MATCH-01, VK-MATCH-03, VK-TAX-01, target JD/application snapshot và provider thật khi tạo roadmap.

**Phạm vi file / đầu ra:** Gap analyzer/roadmap endpoints/prompts, snapshot binding và output tests.

**Các bước cần thực hiện:**

- [ ] Kiểm năm nhóm gap theo target JD; unknown/evidence missing có nguồn.
- [ ] LLM roadmap chỉ diễn giải gap với mục tiêu học tập thực tế, không sửa score/profile.
- [ ] Xử lý unavailable/sai schema/retry đúng contract; gửi H5 success/error examples cho GK.

**Kiểm chứng / điều kiện hoàn thành:** Grounded gap/roadmap output + CV before/after bất biến + API tests; không mở roadmap nâng cao.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-DATA-01 — Nhãn độc lập

**Owner:** Việt Khang. **Ngày mục tiêu:** 11/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Bắt đầu từ ngày 2 khi GK-DATA-01, GK-DATA-02 gửi raw samples/guide, không chờ sửa xong scoring. Ghi vào file nhãn riêng trước khi xem nhãn GK; hoàn tất và hòa giải ngày 4. GK sở hữu canonical labels/split/hash qua GK-DATA-04; VK đọc bản khóa để đo, không tuning theo test rồi gọi đó là test độc lập.

**Đầu vào / phụ thuộc:** GK-DATA-01/02; bắt đầu09/12, hoàn tất/hòa giải11/12; không phụ thuộc parser/scoring sửa xong.

**Phạm vi file / đầu ra:** labels_vk riêng, nhận raw data/guide; canonical data do GK quản lý.

**Các bước cần thực hiện:**

- [ ] Gán field extraction/relevance độc lập chưa xem nhãn GK tương ứng.
- [ ] Ghi snippet/unit/unknown/uncertain và giữ file nhãn riêng.
- [ ] Hòa giải sau hai nhãn; GK-DATA-04 xuất canonical labels/split/hash, VK chỉ đọc bản khóa để đo.

**Kiểm chứng / điều kiện hoàn thành:** labels_vk/version + reconciliation input; không tự sửa dataset.json/nhãn chuẩn để nâng metric.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.5. Ngày 12/12/2026 — Evaluator thật, AI metrics và security

#### VK-EVAL-02 — Hoàn tất evaluator thật

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Lấy rank/score/evidence từ application engine/backend; bỏ ranker 60/40, GitHub=88 và penalty mô phỏng khỏi phép đo sản phẩm. Giữ raw response, lỗi và thời gian từng case.

**Đầu vào / phụ thuộc:** VK-EVAL-01, H3 và H4 khóa; H5 cho nhóm GitHub/gap cần đo.

**Phạm vi file / đầu ra:** Evaluator/metric code và machine outputs của VK.

**Các bước cần thực hiện:**

- [ ] Loại ranker60/40, GitHub88 và penalty mô phỏng khỏi phép đo sản phẩm.
- [ ] Chạy backend engine đúng version, preserve error/timeout/raw outputs từng case.
- [ ] Tách experiment config/baselines khỏi production policy và labels chuẩn; kiểm mapping case IDs.

**Kiểm chứng / điều kiện hoàn thành:** Evaluator dùng stored/live backend result, raw responses và version manifest; không chỉ runner exit0.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-EVAL-03 — Extraction metrics

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Đo Precision/Recall/F1 theo field, micro/macro và theo ngành/ngôn ngữ/định dạng. Gồm skills, Required/Preferred, experience/unit, education, projects/certifications và evidence; giữ parse failures trong báo cáo.

**Đầu vào / phụ thuộc:** VK-EVAL-02, H4 khóa, parser/provider versions cố định.

**Phạm vi file / đầu ra:** Extraction evaluation code, results per-case/per-field.

**Các bước cần thực hiện:**

- [ ] Đo skills/priority/experience+unit/education/projects/certifications/snippets.
- [ ] P/R/F1 per-field, micro/macro và ngành/ngôn ngữ/format; giữ parse failures.
- [ ] Kiểm denominator/unknown/missing rules và evidence grounding bằng sample review.

**Kiểm chứng / điều kiện hoàn thành:** Raw per-case fields + metrics report có sample sizes/versions; không chỉ skills list hoặc text-only fixtures cho mọi format.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-EVAL-04 — Ranking metrics

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** P@3/5, NDCG@3/5 theo JD và trung bình; pool đủ ứng viên, relevant threshold và tie handling cố định. Đối chiếu cách tính bằng các ví dụ nhỏ kiểm tra tay.

**Đầu vào / phụ thuộc:** VK-EVAL-02, H4 relevance labels khóa, cùng score/method version.

**Phạm vi file / đầu ra:** Ranking metrics implementation/report và checks nhỏ.

**Các bước cần thực hiện:**

- [ ] P@3/5,NDCG@3/5 theo JD và aggregate, relevant threshold/ties/pool rõ.
- [ ] Kiểm công thức bằng ví dụ tính tay nhỏ trước số liệu final.
- [ ] Giữ ca thất bại/pool thiếu và limitations; không tái dùng report P@5 lịch sử mâu thuẫn.

**Kiểm chứng / điều kiện hoàn thành:** Per-JD/per-case ranking CSV + math self-check + metrics; sample sizes và relevant convention công khai.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-EVAL-05 — Baseline comparison

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** So exact/alias, structured-only và hybrid trên cùng dataset/snapshot theo phạm vi thực thi được; GitHub ablation riêng JD IT phù hợp. Cấu hình baseline chỉ phục vụ đo, không tự đổi production policy.

**Đầu vào / phụ thuộc:** VK-EVAL-02, VK-EVAL-03, VK-EVAL-04 và H4; cùng data/snapshot cho các biến thể.

**Phạm vi file / đầu ra:** Experiment harness/config và baseline reports; không production scoring policy.

**Các bước cần thực hiện:**

- [ ] So exact/alias, structured-only, hybrid theo scope thực thi.
- [ ] GitHub ablation chỉ JD IT phù hợp và cùng evidence snapshot.
- [ ] Không tuning trên test rồi gọi independent evaluation; không sửa labels/production weights để baseline thuận lợi.

**Kiểm chứng / điều kiện hoàn thành:** Experiment manifest + side-by-side metrics, raw cases và hạn chế; biến thể chưa chạy ghi NOT_RUN.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-SEC-01 — API security

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Candidate A/B, HR tenant A/B, Admin; kiểm tra CV/file/evidence/report/snapshot và quyền cấu hình AI/phê duyệt công ty. HR bị đình chỉ với session cũ phải bị chặn cả direct screening. Thử upload/path/HTML và payload provenance giả.

**Đầu vào / phụ thuộc:** VK-ENV-01, VK-HR-01, test identities/tenants riêng; GK-SEC-01 bàn giao browser repro.

**Phạm vi file / đầu ra:** Server authorization/upload/security negative tests và fixes.

**Các bước cần thực hiện:**

- [ ] Kiểm route và file/CV/evidence/report/snapshot chéo owner/tenant/roles.
- [ ] HR suspended với session cũ bị chặn cả direct screening; client không tự cấp admin/HR privileges.
- [ ] Thử path/HTML/upload/provenance payload; fix server boundary, không chỉ ẩn nút Frontend.

**Kiểm chứng / điều kiện hoàn thành:** Negative API matrix + status/persisted assertions + sanitized logs; browser regression từ GK.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-SEC-02 — Session và Worker boundary

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Thử expired access, refresh rotation/reuse, logout/reset; không nhận lại token cũ. Kiểm tra throttle login theo deployment và internal token/isolation thực tế; đối chiếu contract, không suy diễn Worker đã public hay đã được bảo vệ.

**Đầu vào / phụ thuộc:** VK-ENV-01, VK-PROVIDER-01 và auth/test accounts; provider config hợp lệ.

**Phạm vi file / đầu ra:** AuthService/SecurityConfig/OAuth/session, Worker auth/deployment boundary.

**Các bước cần thực hiện:**

- [ ] Thử expired access, refresh rotation/reuse, logout/reset, role/link integrity.
- [ ] Đối chiếu login throttling thực tế và burst test trên env riêng; internal token/isolation đúng deployment.
- [ ] Fail-closed và che secrets; xử lý mismatch contract/implementation có căn cứ, không suy diễn internet exposure.

**Kiểm chứng / điều kiện hoàn thành:** Session/internal-auth API/runtime checks + config evidence; không bỏ security checks để pass flow.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-EVAL-06 — Evaluation report

**Owner:** Việt Khang. **Ngày mục tiêu:** 12/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Lưu CSV per-case, raw outputs, model/prompt/policy/engine/data versions, ngưỡng nội bộ đã chốt trước đo và achieved/not achieved. Đánh dấu số liệu lịch sử; không tái dùng các report P@5 mâu thuẫn như kết quả release.

**Đầu vào / phụ thuộc:** VK-EVAL-02, VK-EVAL-03, VK-EVAL-04, VK-EVAL-05, fixed labels/model/prompt/engine/policy versions.

**Phạm vi file / đầu ra:** Raw outputs/CSV và AI report nguồn VK; GK hợp nhất báo cáo tổng.

**Các bước cần thực hiện:**

- [ ] CSV gồm case IDs/snapshot/prediction/labels/status/timing và lỗi.
- [ ] Báo achieved/not achieved theo threshold nội bộ chốt trước đo; ghi dataset size/split/limitations.
- [ ] Gửi GK-MATCH-04 report/raw IDs để UI đối chiếu; giữ lịch sử nhãn rõ, không sửa raw logs.

**Kiểm chứng / điều kiện hoàn thành:** Reproducible eval report + manifest/hash/raw cases; không gọi match score là probability tuyển dụng.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.6. Ngày 13/12/2026 — Hiệu năng, recovery, DB, gates và runbook

#### VK-PERF-01 — Đo hiệu năng

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Đo p50/p95 theo extraction/structuring/embedding/matching/API và end-to-end; cold/warm tách riêng, cache hit/miss; ghi số mẫu, phần cứng/model, concurrency, timeout/error counts. Không dùng test dựng DTO hằng số làm benchmark pipeline.

**Đầu vào / phụ thuộc:** H6, fixed config/model/policy; slot độc quyền hoặc stack tách GK E2E.

**Phạm vi file / đầu ra:** Performance scripts/raw timing outputs và telemetry server.

**Các bước cần thực hiện:**

- [ ] Đo p50/p95 từng stage và end-to-end, số mẫu và phần cứng/concurrency.
- [ ] Cold/warm tách riêng, cache hits/misses, timeouts/failure counts và throughput.
- [ ] Kiểm không có browser writes/load ngoài làm nhiễu; không dùng DTO hằng số làm benchmark pipeline.

**Kiểm chứng / điều kiện hoàn thành:** Raw timing CSV + run environment/method/counters; kết luận theo tải quan sát, không suy diễn production scale.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-PERF-02 — Đồng thời

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Ít nhất 10 tác vụ song song; đối chiếu số application/job/snapshot trước–sau, không mất/trùng hoặc lẫn kết quả; lưu queue/lease state và throughput quan sát được.

**Đầu vào / phụ thuộc:** VK-APPLY-03, VK-APPLY-04, VK-VECTOR-01, H6 và env/namespace riêng.

**Phạm vi file / đầu ra:** Concurrency/queue/lease tests và result reconciliation.

**Các bước cần thực hiện:**

- [ ] Chạy ít nhất10 tác vụ song song có IDs/payload đã ghi.
- [ ] So counts trước–sau, unique application/job/snapshot và đúng result owner.
- [ ] Kiểm retry/lease/inflight collisions, throughput và errors; không tạo data trùng trong DB acceptance của GK.

**Kiểm chứng / điều kiện hoàn thành:** Concurrent run manifest + queue/lease/query/log evidence không mất/trùng/lẫn kết quả.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-RECOVERY-01 — Recovery và provider failure

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kill/restart Worker, restart Backend, timeout, 401, 429, 5xx; job phục hồi/idempotent, lease xử lý đúng, retry hữu hạn, auth/config fail-fast; UI nhận trạng thái thật.

**Đầu vào / phụ thuộc:** H6 + slot fault/recovery; phối hợp GK-E2E-04 nếu kiểm UI lỗi.

**Phạm vi file / đầu ra:** Worker/Backend recovery và provider failure handling/tests.

**Các bước cần thực hiện:**

- [ ] Kill/restart Worker/Backend theo runbook trên env test, kiểm lease và job recovery.
- [ ] 401/config fail-fast,429/timeout/5xx bounded retry, idempotent dispatch/result.
- [ ] Ghi app/job state trước–sau; khôi phục môi trường và báo GK lúc sẵn sàng, không fault chen run thường.

**Kiểm chứng / điều kiện hoàn thành:** Restart/fault logs + persisted state/counters; không mất/trùng job và UI nhận trạng thái thật.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-DB-01 — Migration

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P1 (điều kiện bàn giao). **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** DB mới migrate đến phiên bản hiện hành (baseline phân tích V51); nâng cấp bản sao DB cũ giữ dữ liệu. Ghi migration/checksum/count trước–sau, không sửa migration cũ. Chỉ làm trên DB dùng để kiểm chứng.

**Đầu vào / phụ thuộc:** Migration hiện hành + bản sao DB cũ; không DB chính.

**Phạm vi file / đầu ra:** Flyway migration verification và disposable DB snapshots.

**Các bước cần thực hiện:**

- [ ] Migrate DB mới và upgrade copy, baseline phân tích V51 nhưng dùng actual revision.
- [ ] So schema/history/checksum/counts/IDs giữ dữ liệu.
- [ ] Không rewrite checksum migration cũ; nếu fix cần additive migration theo rule dự án.

**Kiểm chứng / điều kiện hoàn thành:** Fresh/upgrade logs + before/after schema/data evidence; chỉ nghiệm thu env đã chạy.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-DB-02 — Backup/restore

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P1 (điều kiện bàn giao). **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Backup DB và uploads, restore vào môi trường tách biệt; mở CV gốc, snapshot, application và evidence; so IDs/checksums. Backup tạo được nhưng chưa restore không đủ PASS.

**Đầu vào / phụ thuộc:** VK-DB-01, storage mapping, isolated restore target và backup nguồn hợp lệ.

**Phạm vi file / đầu ra:** scripts/midcv_backup.py, DB/uploads backup/restore và verification.

**Các bước cần thực hiện:**

- [ ] Backup DB+uploads cùng phạm vi; restore vào env tách biệt.
- [ ] Mở CV/app/evidence và so checksum/IDs/version sau restore.
- [ ] Ghi runbook commands/results; GK-REL-01 chạy lại bản sao đã bàn giao, không cho reset DB chính.

**Kiểm chứng / điều kiện hoàn thành:** Backup/restore logs + content/checksum verification; tạo dump thành công chưa đủ PASS.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-QA-02 — Release gates

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Full required Backend/Worker tests không failures/errors, boundary gate đạt theo quyết định kiến trúc đúng; lint errors không được che bằng ratchet. Skips có lý do, luồng lõi chưa chạy là BLOCKED/NOT_RUN.

**Đầu vào / phụ thuộc:** Bản sửa liên quan tích hợp; GK-FE-02 gửi FE command/logs để gom release checks.

**Phạm vi file / đầu ra:** Backend/Worker required gates, module boundaries và CI owner VK.

**Các bước cần thực hiện:**

- [ ] Chạy full required suites server và boundary strict, lưu raw exits/counts/skips.
- [ ] Tích hợp checks FE vào workflow chỉ khi cần, nhận command từ GK không tự sửa FE package/source.
- [ ] Sửa root cause test failures/boundaries có quyết định đúng, không nới baseline/giảm collection.

**Kiểm chứng / điều kiện hoàn thành:** Required gates report theo revision; full project kết luận cần cả FE/live evidence, không unit-only.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-OPS-01 — Runbook kỹ thuật

**Owner:** Việt Khang. **Ngày mục tiêu:** 13/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Hướng dẫn prereqs, config mẫu không secret, start/stop, health, migration, provider/OCR setup, backup/restore, lỗi thường gặp và vị trí log. Ghi quyền cấp gói demo minh bạch, không fake payment.

**Đầu vào / phụ thuộc:** VK-ENV-01, VK-PROVIDER-01, VK-DB-01, VK-DB-02, biết actual environment; viết nháp trước ngày13.

**Phạm vi file / đầu ra:** Technical README/runbook/config examples và server setup docs VK.

**Các bước cần thực hiện:**

- [ ] Prereqs/config/start-stop/health/OCR/provider/migrate/backup-restore theo kết quả thật.
- [ ] Lỗi thường gặp/log locations và package demo configuration minh bạch; không lộ credentials.
- [ ] Bàn giao H7 candidate/runbook cho GK-REL-01; không chờ release tag mới kiểm hướng dẫn.

**Kiểm chứng / điều kiện hoàn thành:** Runbook người khác làm theo được, config samples non-secret và linked test evidence.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

### 5.7. Ngày 14/12/2026 — Tài liệu kỹ thuật, review chéo và release

#### VK-DOC-01 — Chốt thiết kế kỹ thuật

**Owner:** Việt Khang. **Ngày mục tiêu:** 14/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Kiến trúc Frontend/Backend/Worker/DB/provider/storage, ERD và ràng buộc, API/mã lỗi, state flow, scoring version/policy/weights và provenance khớp release. Phân biệt application/direct screening nếu cùng trình bày.

**Đầu vào / phụ thuộc:** Actual code/schema/policy/H0…H7; GK-DOC-01/03 cung cấp UI/UC draft.

**Phạm vi file / đầu ra:** Kiến trúc/ERD/API/state/scoring specification nguồn VK và SSOT sync theo quyết định.

**Các bước cần thực hiện:**

- [ ] Đối chiếu thành phần/service/storage/security và ERD constraints/version/snapshot/vector.
- [ ] Endpoint/mã lỗi/role/state/formula khớp code; phân biệt hai scoring flow nếu có.
- [ ] Gửi technical source cho GK hợp nhất report, không cùng sửa file report tổng hoặc UC thuộc GK.

**Kiểm chứng / điều kiện hoàn thành:** Technical diagrams/specs + source/version references + GK review comments; SSOT đổi nghiệp vụ cần xác nhận trước.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-DOC-02 — Chốt chương đánh giá

**Owner:** Việt Khang. **Ngày mục tiêu:** 14/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Dataset/nhãn/split, metrics/baselines, repeatability, performance/resilience, security và limitations có evidence. Không gọi điểm phù hợp là xác suất tuyển dụng thành công.

**Đầu vào / phụ thuộc:** VK-EVAL-06, VK-PERF-01, VK-PERF-02, VK-RECOVERY-01, VK-DB-01, VK-DB-02, VK-QA-02 và GK live results cho phần liên quan.

**Phạm vi file / đầu ra:** Chương AI/performance/security/limitations nguồn VK.

**Các bước cần thực hiện:**

- [ ] Viết phương pháp/data/metrics/baselines, repeatability/resilience và security evidence.
- [ ] Ghi sample/environment/versions, lỗi/chưa chạy và hạn chế; không production-ready từ mock.
- [ ] Bàn giao source chapter cho GK-DOC-03, cùng rà số liệu tổng; không ghi đè report tổng của GK.

**Kiểm chứng / điều kiện hoàn thành:** Chương đánh giá tái lập và linked raw evidence; không đánh dấu toàn đề tài PASS khi gate còn BLOCKED.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-REL-01 — Kiểm tra chéo phần GK

**Owner:** Việt Khang. **Ngày mục tiêu:** 14/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Tự chạy hướng dẫn người dùng, account mới, CV/application/HR decision; ghi bước không rõ và lỗi không tái hiện được. GK sửa hoặc ghi blocker trước sign-off.

**Đầu vào / phụ thuộc:** H7 candidate và GK user guide/demo script; accounts riêng.

**Phạm vi file / đầu ra:** Biên bản review độc lập user journey, chỉ đọc Frontend/source GK.

**Các bước cần thực hiện:**

- [ ] Tự làm account→CV→apply→HR evidence/decision theo hướng dẫn.
- [ ] Ghi bước mơ hồ, lỗi UI/contract và IDs/trace; server issue VK sửa, Frontend issue GK sửa.
- [ ] Chạy lại phần ảnh hưởng trên candidate mới trước VK-REL-02; không tự chỉnh Frontend để demo qua.

**Kiểm chứng / điều kiện hoàn thành:** Independent-run record + findings closed hoặc blocker; không chờ tag final để bắt đầu review.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-REL-02 — Chốt revision release

**Owner:** Việt Khang. **Ngày mục tiêu:** 14/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Ghi commit/tag, dependency/migration/model/prompt/policy/dataset versions và evidence manifest. Chỉ tạo bản chốt khi các gate đạt; thao tác xuất bản/push theo phạm vi được giao riêng.

**Đầu vào / phụ thuộc:** H7 review VK-REL-01 + GK-REL-01/GK-DEMO-02 và required gates đạt.

**Phạm vi file / đầu ra:** Revision/tag/release manifest chuẩn và version inventory VK.

**Các bước cần thực hiện:**

- [ ] Chốt candidate accepted, dependency/migration/model/prompt/policy/data versions và hash manifest.
- [ ] Giữ một manifest chuẩn cho GK-REL-03 copy, không thay versions âm thầm sau quay video.
- [ ] Tag/commit chỉ đúng scope đã được giao; push/merge/deploy/publish cần authorization riêng, context không tự cấp quyền.

**Kiểm chứng / điều kiện hoàn thành:** Release manifest gắn revision/evidence, known limitations; không hứa hoàn tất khi AC lõi BLOCKED.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

#### VK-REL-03 — Kiểm tra gói kỹ thuật

**Owner:** Việt Khang. **Ngày mục tiêu:** 14/12. **Ưu tiên:** P0. **Trạng thái:** TODO.

**Nội dung gốc đầy đủ:** Source, config examples, runbook, seed demo có nguồn, backup đã restore; loại secrets/token và PII không cần thiết; so hash/gói bàn giao với manifest.

**Đầu vào / phụ thuộc:** VK-REL-02 và ZIP/index GK-REL-03; final check sau đóng gói.

**Phạm vi file / đầu ra:** Review technical package/release artifacts; không trực tiếp ghi evidence ZIP của GK.

**Các bước cần thực hiện:**

- [ ] So source/config/runbook/seed/backup/report/raw data versions với manifest.
- [ ] Rà secrets/token/PII, file availability và checksum/restore evidence.
- [ ] Thiếu/sai gửi GK đóng gói lại, kiểm lại hash cuối; không tự sửa raw outputs/ZIP cạnh tranh.

**Kiểm chứng / điều kiện hoàn thành:** Final package checklist/checksums và issues resolved; chưa kiểm gói cuối thì task chưa DONE.

**Giới hạn owner:** Chỉ sửa phạm vi VK của task; Frontend/data chuẩn/report tổng/evidence ZIP thuộc GK thì gửi bàn giao/blocker, không chỉnh thay.

## 6. Mã nguồn và lệnh kiểm chứng bắt đầu

Các đường dẫn tương đối với repository; phải rà callers/tests trước sửa, không coi bảng là quyền refactor cả module.

| Nhóm | Điểm bắt đầu |
|---|---|
| Apply/rescore | `backend/src/main/java/com/platform/recruitment/application/ApplicationAiDispatch.java`, `ApplicationService.java` |
| CV/provenance/version | `backend/src/main/java/com/platform/recruitment/cv/CVService.java`, `UpdateCVDraftRequest.java`, `CVImageSetService.java` |
| JD/extraction/provider | `ai-worker/app/services/jd_parser.py`, `document_extractor.py`, `text_quality_evaluator.py`, `cv_structuring_service.py`, `structured_cv_validator.py`, provider client hiện hành |
| Vector | `backend/src/main/java/com/platform/recruitment/embedding/VersionedEmbeddingLifecycle.java`, `PgvectorCosineSimilarity.java`; `ai-worker/app/services/embedding_service.py` |
| Matching/ranking | `backend/src/main/java/com/platform/recruitment/matching/MatchingEngineService.java`, `JobMatchingPolicy.java`, `CandidateRankingService.java`, `CandidateRankingResponse.java`, `Scoring.java` |
| Worker/GitHub/taxonomy | `backend/src/main/java/com/platform/recruitment/worker/PipelineWorker.java`, `github/ApplicationGithubEvidenceService.java`, `taxonomy/TaxonomyService.java`; `ai-worker/app/services/taxonomy_normalizer.py` |
| Auth/HR/gap | `backend/src/main/java/com/platform/recruitment/auth/`, `config/SecurityConfig.java`, company/job/application controllers/services và gap/roadmap callers hiện hành |
| Evaluator | `ai-worker/app/evaluation/eval_runner.py`, adapter/metric code; data JSON chuẩn chỉ đọc do GK sở hữu |
| Gates/deploy | `.github/workflows/`, `scripts/ci/verify_debt_baseline.py`, `scripts/check_module_boundaries.py`, Compose, `backend/src/main/resources/db/migration/`, `scripts/midcv_backup.py` |

| Nơi chạy | Lệnh kế hoạch | Giới hạn |
|---|---|---|
| Repo root | `git status --short`, `git rev-parse HEAD`, `git diff --check` | Không reset/clean/checkout chéo |
| Repo root | `python scripts/check_module_boundaries.py` | Lưu failures; không nới baseline để xanh |
| `backend` | `mvn test` | Chọn profile/DB môi trường đúng; tests tên Integration có thể dùng mocks |
| `ai-worker` | `python -m pytest` | Đúng dependencies/config; ghi mock/offline/live rõ |
| `ai-worker` | `python -m pytest tests/test_isolated_document_extraction.py` | Test local extraction/OCR, đối chiếu AC giữ ký tự với file thật |
| Live/API/eval/recovery | Dùng scripts/commands hiện hành đã đọc và cấu hình đúng | Không bịa tên endpoint/class/flags chưa kiểm; không chạy side effects vào DB chính |

Lệnh là hướng dẫn chuẩn bị, không phải kết quả đã chạy. Không tự chạy FE checks bằng cách sửa source/config GK; nhận FE commands/logs và tích hợp CI trong phạm vi VK khi cần.

## 7. Definition of Done và chất lượng bằng chứng

- Mỗi task đủ nội dung/scope, validation/error handling và tests phù hợp; code/DB invariants đúng ngay cả client gửi payload trái UI.
- Có revision/config/model/prompt/policy/data versions cần thiết, command/steps, time, environment, raw exit/API status, IDs và expected/actual.
- Mock/unit/schema-only/real DB/provider/browser-live phân biệt rõ. Script exit0 không chứng minh AI quality hoặc full release đã đạt.
- AC chi tiết trong SSOT là chuẩn; bảng AC01…AC19 ở checklist tổng để tổng hợp, không giảm coverage. VK giao kết quả server/AI/security/performance/restore cho GK-REL-02, không sửa acceptance matrix thay GK.
- P/R/F1/P@K/NDCG/p50/p95 có raw cases/sample size và method; không bỏ ca khó hoặc dùng historical report như release hiện tại.
- Provider errors, missing vectors, pending/fallback có status thật; secrets/PII được che; không tự tạo claim/evidence.
- DONE khi đủ acceptance và review phù hợp. Thiếu GK labels/UI evidence/runtime thì chờ phần phụ thuộc, vẫn tiếp tục việc VK độc lập, không vượt scope để đóng task.

| Task | Trạng thái | Phần đã làm | Đầu vào còn chờ | Revision | Check/result | Evidence | Việc tiếp theo |
|---|---|---|---|---|---|---|---|
| VK-APPLY-01 | TODO | — | Runtime DB | — | NOT_RUN | — | Rà query/callers |

## 8. Đầu ra Việt Khang phải bàn giao

1. Backend/Worker/infra/tests đúng45 task, contract H0/H1/H2/H3/H5 và source changes theo revision.
2. Pgvector/score/repeatability/grounded evidence và API/security logs có IDs/version.
3. labels_vk độc lập; evaluator thật, raw cases/metrics/baselines và report nguồn, không chỉnh canonical data GK.
4. Performance/concurrency/recovery/migration/restore evidence trên môi trường có phạm vi rõ.
5. Kiến trúc/ERD/API/formula/technical chapters, runbook/config examples gửi GK tổng hợp.
6. Release candidate/manifest, review chéo phần GK và final technical-package checks sau GK đóng ZIP.
7. Known limitations/blockers còn lại trung thực; không tuyên bố whole-system PASS từ code/unit/build.

## 9. Kế hoạch, nguồn và phạm vi xác minh

- 08–14/12 là mục tiêu nội bộ có điều kiện; đề cương đến26/12 chưa được xác nhận là hạn nộp chính thức. Không đổi AC để vừa lịch.
- Dự toán tổng gốc VK44 giờ, GK40 giờ +14 giờ dự phòng là ước lượng; độ chi tiết này phải ước lượng lại theo baseline thực, không lấy số task tính phần trăm.
- Checklist tổng phiên bản1.3 và sáu SSOT/AGENTS kiểm soát scope. Context tách owner không thay thế quyết định nghiệp vụ/ủy quyền vận hành/publish.
- Nếu source/checklist thay đổi, đối chiếu lại context/revision và dependencies; không tự mở rộng sang tasks GK.
- Lần này chỉ tạo context và đồng bộ mã tài liệu; không sửa code, không chạy acceptance, không xác nhận45 task đã hoàn thành.

**Nguồn local:** `D:\Personal\Downloads\SE121_Checklist_7_ngay_Viet_Khang_Gia_Khang.md`; `D:\Personal\Downloads\SE121_Danh_gia_va_lo_trinh_7_ngay.md`; AGENTS và sáu SSOT tại repository nêu ở đầu file.

**SHA-256 checklist tổng tại thời điểm xuất:** `740eaf09382b069c027dec15dce400208629a125ae35a99f51f69672f50eedd6`.

## 10. Bảng đối chiếu mã cũ → mã chức năng

Mã cũ chỉ dùng tra lịch sử; log/task mới sử dụng mã chức năng. Nội dung/ngày/ownership giữ nguyên.

| Mã cũ (chỉ tra lịch sử) | Mã mới (sử dụng từ nay) | Tên task |
|---|---|---|
| `VK-01` | `VK-BASE-01` | Khóa baseline |
| `VK-02` | `VK-ENV-01` | Chạy dịch vụ |
| `VK-03` | `VK-PROVIDER-01` | Kiểm tra provider thật |
| `VK-04` | `VK-QA-01` | Chạy baseline Backend/Worker |
| `VK-05` | `VK-APPLY-01` | Sửa rescore |
| `VK-06` | `VK-APPLY-02` | Kiểm chứng rescore |
| `VK-07` | `VK-JD-01` | Grounding kỹ năng JD |
| `VK-08` | `VK-JD-02` | Required/Preferred |
| `VK-09` | `VK-JD-03` | Đơn vị kinh nghiệm |
| `VK-10` | `VK-JD-04` | Regression parser/provider |
| `VK-11` | `VK-CV-01` | Bảo vệ CV payload |
| `VK-12` | `VK-CV-02` | Bảo toàn CV version/file |
| `VK-13` | `VK-APPLY-03` | Eligibility và submit |
| `VK-14` | `VK-APPLY-04` | Snapshot/idempotency |
| `VK-15` | `VK-VECTOR-01` | Chứng minh vector |
| `VK-16` | `VK-MATCH-01` | Điểm và giải thích |
| `VK-17` | `VK-MATCH-02` | Repeatability |
| `VK-18` | `VK-MATCH-03` | Công bố scoring contract |
| `VK-19` | `VK-EVAL-01` | Evaluator adapter |
| `VK-20` | `VK-GITHUB-01` | GitHub thật |
| `VK-21` | `VK-GITHUB-02` | Chính sách GitHub |
| `VK-22` | `VK-GITHUB-03` | Lỗi và chất lượng evidence |
| `VK-23` | `VK-TAX-01` | Taxonomy đa ngành |
| `VK-24` | `VK-HR-01` | HR API/decision |
| `VK-25` | `VK-GAP-01` | Skill gap/roadmap cơ bản |
| `VK-26` | `VK-DATA-01` | Nhãn độc lập |
| `VK-27` | `VK-EVAL-02` | Hoàn tất evaluator thật |
| `VK-28` | `VK-EVAL-03` | Extraction metrics |
| `VK-29` | `VK-EVAL-04` | Ranking metrics |
| `VK-30` | `VK-EVAL-05` | Baseline comparison |
| `VK-31` | `VK-SEC-01` | API security |
| `VK-32` | `VK-SEC-02` | Session và Worker boundary |
| `VK-33` | `VK-EVAL-06` | Evaluation report |
| `VK-34` | `VK-PERF-01` | Đo hiệu năng |
| `VK-35` | `VK-PERF-02` | Đồng thời |
| `VK-36` | `VK-RECOVERY-01` | Recovery và provider failure |
| `VK-37` | `VK-DB-01` | Migration |
| `VK-38` | `VK-DB-02` | Backup/restore |
| `VK-39` | `VK-QA-02` | Release gates |
| `VK-40` | `VK-OPS-01` | Runbook kỹ thuật |
| `VK-41` | `VK-DOC-01` | Chốt thiết kế kỹ thuật |
| `VK-42` | `VK-DOC-02` | Chốt chương đánh giá |
| `VK-43` | `VK-REL-01` | Kiểm tra chéo phần GK |
| `VK-44` | `VK-REL-02` | Chốt revision release |
| `VK-45` | `VK-REL-03` | Kiểm tra gói kỹ thuật |
