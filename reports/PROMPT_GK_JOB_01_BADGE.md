# Prompt kiểm thử GK-JOB-01 · Chi tiết JD

Mở JD đã đăng bằng Chrome, đối chiếu công ty trong PostgreSQL, GET /api/v1/jobs/{id} và huy hiệu trên FE. Ghi nhận phản hồi trước sửa. Kiểm tra JobResponse, JobService và mapper FE. Chỉ hiển thị huy hiệu khi công ty VERIFIED. Kiểm tra mọi trạng thái khác và null trả false, giữ nguyên quyền xem JD. Không thay dữ liệu, không giả lập API hoặc bỏ assertion. Chạy JobPublicAccessTest, khởi động lại Backend với cấu hình QA, kiểm tra JSON và chạy 17 ca STABLE tuần tự. Giữ ảnh trước và sau, báo rõ lỗi, skip và phạm vi kiểm tra. Không push.
