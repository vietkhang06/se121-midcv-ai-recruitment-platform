# Nâng cấp MidCV từ SE347

## Phạm vi

Đối chiếu bản MidCV và SE347 trong hai ZIP người dùng cung cấp, theo các mục đối sánh, quản lý ứng viên và phương pháp đánh giá ở trang 3–6 của đề cương Đồ án 1.

| Điểm mạnh tham khảo từ SE347 | Hiện trạng trên ZIP MidCV | Nội dung tích hợp |
|---|---|---|
| Báo cáo đối sánh tự đọc trạng thái và dừng ở kết quả cuối. Nguồn `frontend/src/components/matching/MatchingResultPanel.jsx`. | Chi tiết đơn của HR và ứng viên đọc API khi mở. HR có nút cập nhật thủ công. | Tự cập nhật cho trạng thái đang xử lý, chờ vector hoặc chờ chính sách mới. Mỗi lượt chờ 3 giây sau khi yêu cầu trước hoàn tất, tối đa 40 lượt khi trang được hiển thị. Dừng khi có lỗi tải, hết quyền, hết lượt hoặc không còn trạng thái chờ. |
| Phân trang từ truy vấn và kiểm tra kết quả qua repository. Nguồn `backend/.../recruitment/repository/JobRepository.java` và bộ test hiệu năng truy vấn của SE347. | Endpoint ranking có phân trang DTO nhưng đọc, sắp xếp và cắt toàn bộ danh sách trong JVM. | Truy vấn phân trang và đếm ở database cho `GET /api/v1/matching/jobs/{id}/rankings`. Giữ ưu tiên Pgvector hoàn tất, ít kỹ năng bắt buộc thiếu, sau đó điểm tổng và điểm lõi. Tie-break dùng thứ tự giá trị UUID nhất quán. |
| Warm-up, chạy lặp và lưu cấu hình để tái lập benchmark. Nguồn `evaluation/run_final_benchmark.py` và `evaluation/evaluate_stability.py`. | Có công cụ đo HTTP đồng thời và tính ranking metrics từ xuất dữ liệu backend. | Ghi riêng warm-up, cấu hình và từng lượt đo, hỗ trợ kiểm tra ngưỡng p95 và tỷ lệ lỗi. Báo cáo ranking ghi SHA-256 của hai tệp đầu vào và phiên bản policy theo từng JD/phương pháp. Các hàng của một JD/phương pháp phải dùng cùng policy. |

MidCV tiếp tục dùng provider chat/embedding hiện có, OCR, bản CV/JD đã ghim, bộ chấm xác định và GitHub công khai có điều kiện. SE347 có CV upload, lease/retry, sao lưu/khôi phục và bộ kiểm thử quyền. Các chức năng tương ứng đã có trong MidCV, gồm khôi phục lease, retry có backoff và checksum từng tệp CV. Kết quả benchmark deterministic của SE347 thuộc hệ thống và dữ liệu SE347. Phỏng vấn, hợp đồng, lương và nghiệp vụ sau tuyển nằm ngoài giới hạn đề cương.

Phân trang database áp dụng cho endpoint ranking nói trên. Trang xếp hạng vẫn có thể gọi nhiều trang để thực hiện bộ lọc và màn hình tổng hợp hiện có.

## Kiểm thử đã chạy trên bản sửa

| Hạng mục | Kết quả |
|---|---:|
| Frontend contract tests | 80 đạt |
| TypeScript và Next.js production build | Đạt |
| Backend matching, quyết định HR và hàng đợi | 24 đạt, gồm phân trang thực qua Hibernate/H2 ở PostgreSQL mode |
| Python `scripts/tests` | 24 đạt |
| Playwright cho chi tiết hồ sơ và portal | 14 đạt với HTTP fixture |
| Benchmark HTTP loopback | Đã kiểm tra warm-up tách riêng, 4 lượt đo và mã thoát 1 khi vượt ngưỡng |

Bản ZIP MidCV ban đầu có một test fixture Standard dùng trạng thái cũ `HIGH` nhưng kỳ vọng phân loại dành cho `PGVECTOR_READY`. Mình đã tái hiện lỗi trên ZIP gốc và sửa fixture để kiểm tra cả kết quả hoàn tất và điểm tạm. Môi trường kiểm thử backend dùng Java 21 và Maven với thiết lập compiler cục bộ. Benchmark loopback xác nhận hành vi công cụ, số liệu đó không đo hiệu năng của MidCV triển khai thật.

## Nghiệm thu trên hệ thống của nhóm

1. **Luồng giao diện.** Tạo JD, tải/xác nhận CV và nộp đơn mới có đồng ý AI. Mở cùng Application ID ở hai tài khoản ứng viên và HR. Lưu ảnh lúc chờ và lúc có kết quả. Kiểm tra trường hợp không đồng ý AI hoặc gói không đủ điều kiện vẫn xem và xử lý đơn theo quyền. Kiểm tra kết quả ghi trong API khớp ảnh.
2. **Đối sánh và truy nguồn.** Dùng [quy trình ARCH-01/02](ARCH_01_02_LIVE_ACCEPTANCE.md) để đối chiếu API với PostgreSQL và phép tính Pgvector trên đúng bản CV và JD đã ghim. Chạy thêm ca GitHub công khai cho JD IT đủ điều kiện, JD IT không có GitHub và JD ngoài IT. Lưu bằng chứng bằng công cụ kiểm tra GitHub hiện có.
3. **Chất lượng.** Chạy `scripts/evaluation/extraction_metrics.py` trên nhãn độc lập của JD/CV. Với xếp hạng, dùng JSONL xuất từ endpoint backend và một JSONL nhãn độc lập. Ghi phiên bản policy cho từng hàng. Khi đánh giá hạng chính thức, dùng rank=null cho ứng viên chỉ có điểm tạm. Ghi rõ dữ liệu gán nhãn, phiên bản triển khai, và kết quả Precision@K/NDCG@K.
4. **Hiệu năng.** Cố định tập test (số JD/ứng viên và cấu hình), rồi đo endpoint ranking trên môi trường test. Ghi ngưỡng trước khi chạy, so sánh các mức tải và dùng log/thời gian từng giai đoạn cho OCR, provider và hàng đợi.

Ví dụ PowerShell cho endpoint ranking trên máy test. Đặt `MIDCV_BENCHMARK_TOKEN` trong phiên terminal riêng nếu cần xác thực. Thay UUID và commit bằng giá trị của môi trường đang đo.

```powershell
python scripts/evaluation/live_api_benchmark.py --url 'http://localhost:8080/api/v1/matching/jobs/JOB_UUID/rankings?page=0&size=20' --warmup-requests 10 --trials 3 --concurrency 1 5 10 --requests-per-level 30 --deployment-revision COMMIT_DANG_CHAY --output evidence/ranking-http.json
python scripts/evaluation/production_ranking_metrics.py --predictions evidence/predictions.jsonl --ground-truth evidence/labels.jsonl --k 5 --deployment-revision COMMIT_DANG_CHAY --output evidence/ranking-quality.json
```

Có thể thêm `--max-p95-ms` và `--max-error-rate` để áp ngưỡng. Công cụ HTTP mặc định yêu cầu mọi yêu cầu đo thành công. Báo cáo tách lượt warm-up và không ghi query string hoặc token. Giữ nguyên hai tệp JSONL đã dùng để đối chiếu SHA-256.

Các kết quả trên chứng minh phần mã và kiểm thử tập trung. Còn cần thu bằng chứng chạy PostgreSQL/pgvector với hosted provider, GitHub và bộ dữ liệu gán nhãn của nhóm để đóng nghiệm thu theo đề cương.
