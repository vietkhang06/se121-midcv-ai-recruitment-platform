# MidCV — Current implementation and verification status

Configuration now uses the [LLM Provider](LLM_PROVIDER_SETUP.md). Historical test entries below retain their original scope.

## Google/GitHub registration and linking (2026-12-03)

Subsequent live defect: Google token/JWKS verification succeeded, but creating a Google pending registration failed because the original V24 database check allowed only GitHub. V51 extends the check to the existing Google/GitHub/LinkedIn providers without rewriting existing rows. Five PostgreSQL scenarios passed after upgrade V50→V51 (`scratch/oauth-google-provider-constraint.log`), including Google/GitHub completion and exchange. Provider identity responses in these tests remain fixtures.

Owner requested removal of the old split login UI. `/login`, `/jobseekers/login` and `/employers/login` now share the existing AuthModal over the home screen through LoginEntry; the obsolete LoginPortal and duplicate login form were removed. OAuth error, safe destination, role routing, close-to-home and cancelled provider-link feedback are retained. Eight focused browser regressions passed (`scratch/login-final-browser.log`), covering all login paths, mobile, language/password controls, application intent and cancelled linking. TypeScript passed. External user sign-in after V51 still requires a fresh provider authorization.

New OAuth identities complete registration with provider name/email and an explicit Candidate/HR choice. HR supplies company name and starts with company verification PENDING. Owner subsequently approved automatic Google/GitHub sign-in/linking for matching verified email on an active, verified local Candidate/HR account. Existing role/company/profile stay unchanged; ADMIN, unverified/disabled local accounts and conflicting provider identities cannot auto-link. Verified provider email is pinned server-side. No mailbox reading or invented profile fields.

Evidence: 20 provider/state/browser-binding/OIDC unit tests passed (`scratch/oauth-provider-flow-final.log`); three HTTP scenarios passed on disposable PostgreSQL with migration V50 and real profile/company/account/session persistence (`scratch/oauth-roles-http.log`). Those HTTP scenarios seed provider identity fixtures; mail is MOCK, not external provider acceptance. Frontend contracts: 80 passed; TypeScript passed. Ten completion/callback/navigation browser cases and one HR linking case passed with API fixtures (`scratch/oauth-browser-completion.log`, `scratch/oauth-hr-link-browser.log`). Early UI runs clicked before React hydration; the test now verifies an interactive control before starting OAuth.

After the verified-email rule change: 24 unit cases passed (`scratch/oauth-auto-link-tests.log`), including existing Candidate/HR auto-link, conflict/unverified/Admin rejection and OIDC key cache/safe retry/fail-closed behavior. Four disposable-PostgreSQL scenarios passed (`scratch/oauth-auto-link-http.log`), including local registration/verification, fixture-provider callback, persisted identity, HTTP exchange without another password, and unchanged profile/company. Live Google token exchange returned HTTP 200; a subsequent Google JWKS connection timeout was observed. Keys now have a five-minute cache and bounded safe GET retry; provider-unavailable errors remain errors and are surfaced clearly. Real user callback after this final change remains pending.

Runtime configuration was reloaded; fresh Chrome contexts reached actual Google and GitHub sign-in pages (`scratch/oauth-provider-live.json`). This proves start/redirect only. Interactive provider authorization, token exchange using the real client secrets and final real-account linking/registration remain pending user authorization. No full external OAuth PASS is claimed. Main local DB was backed up before additive V50 migration; existing accounts, roles and profiles were not rewritten.

## Employer-controlled AI dispatch (2026-12-02)

Approved rule: Candidate preview is optional; legacy Candidate consent does not authorize or block employer scoring. JD/package eligibility, ownership, withdrawal, pinned versions and recruiter plan restrictions remain enforced. Historical eligibility snapshots are not rewritten.

Verification on the working tree: 62 selected backend tests, 80 frontend contracts, TypeScript check, four Quick Apply browser cases and five recruiter-detail browser cases passed. Browser cases use API fixtures. Three HTTP acceptance tests passed against a fresh disposable PostgreSQL database; the real-embedding case used Ollama `bge-m3:latest` (1024 dimensions), persisted `PGVECTOR_READY`, and compared HR/Candidate scores with the stored result despite omitted/false legacy consent. Employer scoring did not require preview; optional preview returned the same core score.

Evidence: `scratch/employer-ai-backend-rerun.log`, `scratch/employer-ai-contracts-final.log`, `scratch/employer-ai-browser.log`, `scratch/employer-ai-hr-browser.log`, `scratch/employer-ai-http-final.log`. The HTTP fixture explicitly drives dispatch/embedding/matching services with the background scheduler disabled and mail mocked. This does not accept the full upload-to-decision workflow, live LLM roadmap generation or scheduled worker recovery. No M05 scoring formula changed.

## ARCH-01 / ARCH-02 (13/11/2026)

Đã bổ sung trạng thái phương pháp matching `PENDING_VECTOR`, `FALLBACK_USED`, `PGVECTOR_READY`, giao diện HR hiển thị điểm tạm tính và công cụ đối chiếu API/SQL thật. **ARCH-01 chưa nghiệm thu**, ARCH-02 chưa có bằng chứng chuyển trạng thái từ vector chờ sang Pgvector trên hệ thống đang chạy. Không nâng các phase `NOT_STARTED` chỉ từ sửa source. Quy trình và điều kiện đóng task: [ARCH_01_02_LIVE_ACCEPTANCE.md](ARCH_01_02_LIVE_ACCEPTANCE.md).

Updated after implementation work on 21/10/2026.

## Verification rule

Source changes, unit tests, compilation and a frontend build do not prove live acceptance. Functional phases without real end-to-end acceptance remain `NOT_STARTED` in the acceptance column below, even when source implementation exists. No production readiness claim is made. The original tracker is retained in `history/IMPLEMENTATION_STATUS_before_approved_remediation.md` as unverified historical assertions.

| Phase | Source implementation | Acceptance status | Remaining evidence |
|---|---|---|---|
| 0 Baseline | ZIP inventory and corrective decision recorded | BLOCKED | Git branch/HEAD/status unavailable in supplied ZIP |
| 1 Local extraction/OCR | Existing extractor code | NOT_STARTED | Real OCR/ground-truth/storage pipeline |
| 2 Structuring/fallback | Existing orchestration; stricter skill/GPA grounding added | NOT_STARTED | Approved live provider and backend integration |
| 3 Draft/review/confirm | Transition/active extraction guards and parent lock added | NOT_STARTED | PostgreSQL concurrency, browser review, file immutability acceptance |
| 4 Taxonomy | Existing code; no algorithm change here | NOT_STARTED | Full taxonomy integration acceptance |
| 5 Matching input/vector | Applied version binding; screening vector/schema boundary repaired | NOT_STARTED | Live DB/pgvector/model and both workflows |
| 6 Scoring/explanation | Existing algorithms retained; saved overall weights used | NOT_STARTED | Golden-score and explanation acceptance through real endpoints |
| 7 GitHub | OAuth identity linking and explicit public-only ownership status implemented; formula unchanged | NOT_STARTED | Provider/API live acceptance, scan/rate-limit acceptance |
| 8 Gap/roadmap | Existing worker source; not expanded by remediation | NOT_STARTED | Backend/UI integration not fully traced in audit |
| 9 HR review/decision | Existing code and corrected document access relation | NOT_STARTED | Live role/tenant/decision acceptance |
| 10 Full integration | Regression and contract tests; OAuth, CV builder and salary source changes implemented | NOT_STARTED | Browser acceptance and full upload-to-decision run with real dependencies |

Additional source work in this delivery: Google/GitHub login and registration callbacks, manual CV draft editor, explicit VND/month salary semantics and negotiable/undisclosed distinction. These do not change the acceptance status: see `IMPLEMENTATION_REPORT_20261021.md` and `MANUAL_ACCEPTANCE_20261021.md` for actual evidence and remaining checks.

See `REMEDIATION_VALIDATION.md` for the actual commands/results of this delivery. Tests labelled Integration in the old tracker may use mocks; they are not reclassified as live tests by their filename. No historical metric is overwritten with an invented replacement.

## Task remediation — 30/10/2026

Bản sửa auth/session/reset, SMTP dispatch, OAuth browser binding, OSIV boundaries, SSE durable replay/reconnect và các nút chưa hoạt động được mô tả tại [TASKS_20261030.md](TASKS_20261030.md).

Trạng thái và log mới nằm trong `task-evidence/20261030/`; các bảng audit lịch sử không thay thế kết quả đó.

Chưa có live PostgreSQL/OAuth/SMTP/restart acceptance trong môi trường bàn giao này.

## Business task remediation — 31/10/2026

C02/J01/P01–P02/G01/Q01–Q03/N01–N02: xem [BUSINESS_TASKS_20261031.md](BUSINESS_TASKS_20261031.md).

Bản này thêm V30, giữ toàn bộ migration trước đó. Kết quả hồi quy được ghi riêng tại `task-evidence/20261031-business/`; không nâng trạng thái live acceptance của các phase chỉ từ kết quả Mockito/H2/HTTP loopback hoặc build frontend.

## Bổ sung nâng cấp sản phẩm — 04/11/2026

Phạm vi, API và bằng chứng kiểm thử của nâng cấp giao diện/nghiệp vụ được ghi tại [product-upgrade/IMPLEMENTATION_AND_ACCEPTANCE.md](product-upgrade/IMPLEMENTATION_AND_ACCEPTANCE.md) và [product-upgrade/API_ADDITIONS.md](product-upgrade/API_ADDITIONS.md). Bằng chứng này không thay thế nghiệm thu chất lượng LLM/OCR/GitHub của các phase trước.

## Bản sửa trên source master(8)

Xem [ma trận và hướng dẫn bàn giao](MIDCV_REMEDIATION_HANDOFF.md) để phân biệt kiểm thử tập trung và các bước nghiệm thu live còn chờ.
