# Phân quyền quản lý thanh toán doanh nghiệp

Hồ sơ HR liên kết người dùng với doanh nghiệp qua `recruiter_profiles.company_id`. V56 bổ sung quyền thanh toán trên hồ sơ thành viên. Doanh nghiệp có nhiều HR cần quản trị viên cấp quyền rõ ràng. Doanh nghiệp có một HR vẫn dùng quyền mua tương thích nếu chưa từng áp dụng chính sách gán quyền. Sau thay đổi lần đầu, doanh nghiệp luôn cần quyền được cấp rõ ràng. Việc đọc và xử lý đơn cũ tiếp tục kiểm tra người tạo cùng phạm vi doanh nghiệp.

## Gán và thu hồi quyền

- Cấp quyền `BILLING_MANAGER` theo cặp doanh nghiệp và người dùng. Người được cấp phải là HR đang hoạt động và thuộc đúng doanh nghiệp. Việc có gói Pro, sở hữu credit hay tạo tin tuyển dụng không cấp quyền này.
- Giai đoạn đầu chỉ cho quản trị viên đang hoạt động cấp và thu hồi quyền, có lý do bắt buộc. Chỉ mở cho chủ doanh nghiệp khi hệ thống có quan hệ sở hữu đã xác minh độc lập. Người dùng không tự cấp quyền cho mình qua hồ sơ.
- Quản trị viên dùng `PUT /api/v1/admin/billing/companies/{companyId}/managers/{userId}` với `granted` kiểu boolean và `reason` tối đa 500 ký tự. Hệ thống kiểm tra tư cách thành viên khi cấp quyền. Việc lưu quyền và ghi `AdminAuditLogService` dùng cùng giao dịch.
- Thay đổi quyền, tạo đơn và mở phiên thanh toán mới dùng khóa giao dịch PostgreSQL theo doanh nghiệp. Thu hồi quyền chặn cấp phiên mới sau thời điểm thu hồi commit. Trigger V56 xóa quyền khi thay đổi thành viên hoặc doanh nghiệp. IPN, đối soát và kích hoạt của đơn đã xác minh giữ luồng hiện có.
- UI hiển thị lý do chặn và hướng liên hệ quản trị viên. UI lấy quyền đã tính từ Backend. Gói doanh nghiệp, số dư credit và dịch vụ JD giữ quyền riêng.

## Ca bắt buộc trước khi mở quyền

| Ca kiểm thử PostgreSQL | Điều kiện đạt |
|---|---|
| Hai quản trị viên cấp hoặc thu hồi đồng thời | Trạng thái quyền nhất quán, không tạo quyền trùng, nhật ký khớp với các thay đổi đã commit |
| Cấp quyền đồng thời với chuyển người dùng sang công ty khác | Công ty cũ không giữ quyền mua hợp lệ |
| Thu hồi đồng thời với hai yêu cầu checkout | Các yêu cầu sau khi thu hồi commit đều bị từ chối và kiểm tra tính duy nhất của đơn trước thu hồi |
| HR bình thường, quản lý doanh nghiệp khác và tài khoản đình chỉ | Tạo đơn và tạo phiên đều bị từ chối |
| Hai IPN thành công lặp lại trong lúc đổi quản lý | Chỉ ghi nhận một giao dịch và kích hoạt một lần sau xác minh |
| Lưu nhật ký thất bại | Giao dịch thay đổi quyền rollback |

Kiểm thử Flyway trên PostgreSQL bao gồm cấp và thu hồi quyền đồng thời, từ chối khác doanh nghiệp, chuyển công ty và rollback khi ghi nhật ký thất bại. Cần kiểm thử riêng việc thu hồi đồng thời với checkout và IPN lặp trong lúc đổi quản lý trước khi phát hành.
