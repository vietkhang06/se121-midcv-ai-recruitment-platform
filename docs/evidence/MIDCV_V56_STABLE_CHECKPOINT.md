# MidCV V56 — STABLE CHECKPOINT — NOT RELEASE READY

- Nền `origin/master` tại `6795e8ed27d1a7c8a52c54147e1d7fdda6a5c36f`.
- Nhánh `feat/midcv-v56-verified-checkpoint`. Nhánh tích hợp gốc được giữ để tiếp tục phát triển.
- Dựng và kiểm tra trên worktree checkpoint, với dữ liệu tổng hợp và cơ sở dữ liệu thử riêng.

## Phạm vi

| Nhóm | Nguồn và phụ thuộc |
|---|---|
| Nền tảng | Spring Boot 4.1.3, bộ ánh xạ Jackson tương thích và các ca hồi quy Spring Security, OpenAPI. Runtime Maven được quét theo danh sách phụ thuộc thực tế. |
| Candidate và HR | Quota 5/10 theo Backend, hết hạn Pro, số dư và lot credit FEFO, gói theo JD, idempotency và cách ly doanh nghiệp. V52–V54 giữ số dư trước migration và dữ liệu quyền lợi. |
| JD và lương | V55, DTO lương, form tạo/sửa, hiển thị và lọc. Ca HTTP kiểm tra dữ liệu cũ, các chế độ lương và phân quyền. |
| Thanh toán V56 | Quyền quản lý thanh toán theo công ty, audit nguyên tử, cấp/thu hồi, chuyển công ty và checkout Candidate/HR. Trạng thái giữ `PENDING_PAYMENT → PAID → ACTIVATED`. |
| Frontend | Trang chủ, tìm việc, điều hướng, bảng Candidate, quota CV, Dịch vụ & Credit, lương và checkout. Next.js và cấu hình ESLint lên 16.5.1 để xử lý cảnh báo phụ thuộc. |
| Worker/GitHub/OAuth | Sửa trường tùy chọn trong CV, trạng thái JD `PARTIAL`, bảo toàn snapshot GitHub, phân biệt hết quota và ETag, OAuth phân loại lỗi và từ chối liên kết xung đột. Worker có fixture HTTP xác định. |

Không kèm cấu hình máy, bí mật, ảnh chụp, đầu ra build, tập dữ liệu thật, bộ log thô hay thay đổi đang làm ở evaluator và health Hosted LLM. GitHub chưa có đồng bộ tiếp tục từ điểm dừng và ngân sách phân tích chi tiết. OAuth chưa có hủy/liên kết lại kèm xác thực lại. Kiểm tra thu hồi quyền đồng thời với checkout, IPN lặp trong lúc đổi quản lý và giao dịch MoMo thật vẫn còn.

## Lệnh kiểm chứng

- Frontend trong `frontend` chạy `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:contracts` và `npm audit --omit=dev`. Đặt `NEXT_PUBLIC_API_URL` theo Backend thử trước khi build.
- Từ `frontend`, cấu hình `MIDCV_E2E_WEB_URL`, `MIDCV_E2E_API_URL`, `MIDCV_UI_ACCEPTANCE_API`, `MIDCV_UI_ACCEPTANCE_PASSWORD` và `MIDCV_UI_ACCEPTANCE_CANDIDATE` bằng tài khoản tổng hợp; sau đó chạy `npx playwright test billing-local search-toolbar midcv-redesign-live account-avatar oauth-registration`. Chạy riêng `npx playwright test admin-moderation-workflow --grep "cannot access Admin routes|03: Admin navigation bar"`.
- Backend trong `backend` chạy `mvn test` với `DATABASE_URL`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` trỏ tới PostgreSQL thử. Lượt xác định dùng `MIDCV_LIVE_WORKER_URL=http://127.0.0.1:1/internal/ai` để phân loại ba ca qua Worker thật vào SKIP.
- Đặt `MIDCV_MIGRATION_TEST_MODE=FRESH` hoặc `UPGRADE` trên từng DB trống, chạy `mvn -Dtest=DisposableMigrationValidationTest test`. Khi cổng mặc định đã dùng, đặt `SERVER_PORT=0`.
- Bật `MIDCV_RUN_DISPOSABLE_DB_TESTS=true` và `MIDCV_DISPOSABLE_CREDIT_TEST=true`, khai báo nhóm `MIDCV_DISPOSABLE_DB_*` cho DB thử rồi chạy `mvn -Dtest=RecruiterCreditPurchasePostgresTest,PgvectorLiveDisposablePostgresTest,GitHubProcessingSchemaDatabaseIntegrationTest test`. Ca HTTP dùng `MIDCV_TASK_HTTP=true` trên DB thử tên `midcv_task_<hex>` và `mvn -Dtest=TaskHttpAcceptanceTest test`.
- Worker trong `ai-worker` chạy `python -m pytest -q -m "not live" tests`. Kiểm tra ranh giới module dùng `python scripts/check_module_boundaries.py`. Kiểm tra nguồn dùng `git diff --check` và `git diff --cached --check`.

## Giới hạn nghiệm thu

- Hồi quy Playwright toàn bộ gần nhất trên nhánh tích hợp có 125 PASS, 116 FAIL và 11 SKIP. Lượt đó dùng nguồn khác checkpoint và không được tính là bằng chứng nghiệm thu cho bản này.
- Đối chứng dùng Frontend từ master và Frontend checkpoint trên cùng Backend thử. Ca HR vào cổng tuyển dụng với fixture phiên cũ lỗi ở cả hai bản. Ca menu Admin từng lỗi ở checkpoint khi fixture cũ bị coi là khách; ca được chạy lại bằng fixture trình duyệt cô lập và giữ nguyên các kiểm tra điều hướng. API phân quyền được kiểm thử riêng ở Backend.
- Hosted LLM và Google OAuth live chưa được nghiệm thu. Worker xác định dùng fixture; không suy ra độ sẵn sàng của nhà cung cấp từ kết quả đó.
- MoMo Sandbox bị chặn bởi thông tin merchant và HTTPS IPN công khai. Các ca local chỉ xác nhận luồng và ranh giới quyền khi cổng thanh toán không khả dụng.

## Kết quả trên cây nguồn đã chọn

| Kiểm tra | Kết quả |
|---|---|
| Frontend 16.5.1 | ESLint 0 lỗi và 53 cảnh báo. TypeScript và production build PASS. Contract 80 PASS. |
| Chrome theo phạm vi | 16 PASS cho checkout, tìm kiếm, dashboard/quota, lương, avatar và fixture OAuth. Nhóm điều hướng Admin và chặn quyền 3 PASS. |
| Maven | 615 PASS, 0 FAIL, 59 SKIP. Các ca opt-in dùng DB, HTTP, Inbox, OAuth live và Worker thật giữ điều kiện chạy riêng. |
| Flyway, PostgreSQL và HTTP | FRESH 1 PASS, UPGRADE 1 PASS. PostgreSQL/pgvector và đồng thời mua credit 7 PASS. HTTP 24 PASS, 1 SKIP do cần Worker thật. |
| Nghiệm thu billing | V56 kiểm tra cấp/thu hồi đồng thời, cách ly, chuyển công ty, rollback audit. HMAC và callback local nằm trong Maven. Chưa có thanh toán Sandbox thật. |
| Worker xác định | 271 PASS, 1 ca GitHub live được chạy theo chế độ riêng. |
| Bảo mật | OSV 142 Maven runtime, 0 cảnh báo. Sau khi vá Next.js, npm audit runtime 0 cảnh báo. Kiểm tra ranh giới module và staged diff PASS. |
