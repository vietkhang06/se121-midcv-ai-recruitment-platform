# Bàn giao thanh toán gói MidCV

- Ứng viên xem gói tại `/candidate/account?tab=plan`. HR xem tại `/recruiter/account?tab=plan` và mở ví qua `/recruiter/services`.
- Checkout đọc giá, chu kỳ và quyền lợi từ Backend. Standard của ứng viên có hạn mức 5 CV, Pro 10 CV. Giá hiện hành lần lượt là 49.000 đồng và 199.000 đồng cho Pro ứng viên và doanh nghiệp, mỗi gói 30 ngày.
- Đơn chỉ ghi nhận PAID sau IPN hợp lệ hoặc đối soát phía máy chủ. Chủ đơn bấm Kích hoạt gói sau khi nhận PAID. Lặp lại kích hoạt trả trạng thái đã ghi nhận. Ví credit, gói Pro doanh nghiệp và dịch vụ trên từng JD là các quyền lợi riêng.
- Đơn mới yêu cầu doanh nghiệp đang hoạt động, đã xác minh và người tạo có quyền thanh toán. Với công ty có nhiều HR, quản trị viên dùng API phân quyền được mô tả trong `MIDCV_BILLING_MANAGER_POLICY.md`. Công ty có một HR giữ quyền tương thích cho đến khi quản trị viên áp dụng chế độ gán quyền. Đơn cũ tiếp tục áp dụng quyền của chủ đơn.
- MoMo Test cần bật `MIDCV_BILLING_SANDBOX_ENABLED` và cấu hình an toàn `MIDCV_MOMO_SANDBOX_PARTNER_CODE`, `MIDCV_MOMO_SANDBOX_ACCESS_KEY`, `MIDCV_MOMO_SANDBOX_SECRET_KEY`, `MIDCV_MOMO_SANDBOX_IPN_ORIGIN` và `FRONTEND_PUBLIC_URL`. IPN đầy đủ là origin HTTPS công khai cộng `/api/v1/billing/momo/ipn`. Xác nhận TLS và định tuyến bằng môi trường thử đã được duyệt. Backend chặn profile production.
- Chưa có thông tin merchant và IPN công khai trong môi trường hiện tại. Giao dịch thực, IPN từ MoMo, đối soát và gia hạn qua MoMo chưa được nghiệm thu. Kiểm thử HMAC và kiểm tra giao diện với Sandbox tắt là bằng chứng local.
- Credit được quản trị viên cấp hoặc thu hồi qua chức năng ledger hiện có. Chưa có hợp đồng nạp ví credit qua MoMo.

## Kiểm tra từ thư mục gốc

- Frontend tại `http://localhost:3019` và Backend tại `http://localhost:8091` dùng cơ sở dữ liệu thử PostgreSQL riêng.
- Hai ca Playwright billing chạy với Backend thật. Ca ứng viên xác nhận hạn mức Standard và kiểm tra Backend từ chối tạo đơn khi Sandbox thiếu cấu hình. Ca HR kiểm tra giá gói, điều hướng Dịch vụ & Credit và bố cục ở 390 px.
- Khi có merchant Sandbox và IPN HTTPS đã được duyệt, dùng tài khoản thử độc lập để thực hiện một giao dịch ứng viên và một giao dịch HR. Đối chiếu mã đơn, số tiền, trạng thái từ IPN/đối soát, lịch sử kích hoạt, hạn mới và số dư credit. Gửi lại callback hợp lệ và thử callback sai chữ ký để kiểm tra số lần kích hoạt.
