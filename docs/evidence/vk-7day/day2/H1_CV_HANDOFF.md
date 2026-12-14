# H1 — Bàn giao Hợp đồng CV & JD cho Gia Khang (Ngày 2)

- **Nguồn sự thật:** `docs/API_CONTRACT.md`, `docs/DOMAIN_RULES.md`, code đã kiểm chứng ở revision `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`.
- **Trạng thái:** **READY**

## 1. Hợp đồng CV Update / Confirm / Versioning & Provenance
1. **Upload CV (`POST /api/v1/candidate/cv/upload`) -> `201 Created`:**
   - Lưu file gốc bất biến kèm SHA-256; tạo bản ghi `DRAFT` (`CV_EXTRACTED`).
   - Trích xuất raw text chỉ dùng thư viện local (`pdfplumber`, `python-docx`, `pypdfium2`, `pytesseract`), không dùng LLM.
2. **Đọc & cập nhật bản nháp (`GET/PUT /api/v1/candidate/cvs/{id}/draft`):**
   - Mọi chỉnh sửa của ứng viên gắn provenance tag (`USER_ADDED`, `USER_CONFIRMED`, giữ nguyên `CV_EXTRACTED` cho dữ liệu trích xuất chưa sửa).
   - **Bất biến phiên bản đã xác nhận:** Mọi chỉnh sửa sau khi đã `CONFIRMED` sẽ tạo bản nháp/phiên bản mới (`CVVersion`), **không** ghi đè lên `appliedCvVersion` đã đóng băng trong các `applications` đã nộp trước đó.
3. **Đổi tên CV (`PATCH /api/v1/candidate/cvs/{id}/metadata`) -> `200 OK`:**
   - Chỉ cập nhật `title` (tối đa 255 ký tự), không sửa payload nội dung hay phiên bản.
4. **Xác nhận hồ sơ (`POST /api/v1/candidate/cvs/{cvId}/confirm`) -> `200 OK`:**
   - Chuyển CV sang `CONFIRMED` (`USER_CONFIRMED`) — là điều kiện bắt buộc để xem trước đối sánh (`match`) và nộp đơn (`POST /api/v1/candidate/applications`). Bản `DRAFT` bị chặn matching (`400 Bad Request`).
5. **Tệp minh chứng đính kèm (`POST/GET/DELETE /api/v1/candidate/cvs/{cvId}/attachments`):**
   - `POST` -> `201 Created` (`400 INVALID_ITEM_ID`, `403`, `404 ITEM_NOT_FOUND`, `413`, `415`).
   - `GET` -> `200 OK` (chỉ owner, HR cùng công ty sở hữu snapshot đơn ứng tuyển, hoặc Admin).
   - `DELETE` -> `200 OK` (chỉ khi `DRAFT`).

## 2. Hợp đồng JD Extraction & Experience Normalization (`ai-worker`)
- `POST /internal/ai/jd/extract` (`JDExtractResponse`):
  - `required_skills` và `preferred_skills` tách biệt theo tiêu đề nguồn và chống trùng lặp quote giữa 2 danh sách.
  - Mọi `RequirementEvidence.snippet` đều phải khớp nguyên văn trong `raw_description`; từ chối qualification/seniority bịa đặt (`seniority = "UNSPECIFIED"` nếu không có căn cứ).
  - **Chuẩn hóa kinh nghiệm (`min_years_exp: int`):** Đã sửa `jd_parser.py` để quy đổi đơn vị tháng (`"6 tháng"` -> `0`, `"18 months"` -> `1`, `"24 tháng"` -> `2` năm nguyên) thay vì giữ nhầm số tháng thành số năm.
