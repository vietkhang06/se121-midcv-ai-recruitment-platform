
# MidCV API Contract Specification

> Implementation addendum (21/10/2026): OAuth and salary endpoint details added at the end of this document. These describe the current source contract; provider/database acceptance still requires configured external credentials and a disposable/live verification environment.

> Corrective implementation addendum (19/10/2026): `REMEDIATION_API_CONTRACT.md` defines the actual corrected preview/version/recalculation contract. Other sections below include roadmap examples and have not all been live-verified. A sample JSON is not an observed HTTP result.

Tài liệu này quy định hợp đồng giao tiếp API (API Contract) chính thức giữa các dịch vụ trong hệ thống **AI Recruitment Platform / MidCV**:

1. **Internal AI Worker APIs** (`http://ai-worker:8000/internal/ai/...`) - Giao tiếp nội bộ giữa Spring Boot Backend và FastAPI AI Worker.
2. **Public Candidate & Recruiter APIs** (`https://api.midcv.vn/api/v1/...`) - Giao tiếp giữa Next.js Frontend và Spring Boot Backend.

---

## 1. Internal AI Worker APIs (`/internal/ai/*`)

Các endpoint này chỉ phục vụ giao tiếp nội bộ giữa Backend và AI Worker, yêu cầu header bảo mật nội bộ `X-Internal-Token: <SECRET_TOKEN>`.

### 1.1. Extract Raw Text (Phase 1)

- **Endpoint**: `POST /internal/ai/cv/extract-text`
- **Content-Type**: `multipart/form-data`
- **Request Body**:
  - `file`: File binary (PDF, DOCX, PNG, JPG).
- **Response**: `200 OK`

  ```json
  {
    "raw_text": "NGUYEN VAN A\nSoftware Engineer\n...",
    "extraction_method": "NATIVE_PDF | DOCX_PARSER | OCR_TESSERACT",
    "quality_metrics": {
      "char_count": 1420,
      "word_count": 235,
      "whitespace_ratio": 0.18,
      "printable_ratio": 0.98,
      "quality_flag": "PASSED"
    }
  }
  ```

### 1.2. Parse & Structure CV (Phase 2)

- **Endpoint**: `POST /internal/ai/cv/parse-cv`
- **Content-Type**: `application/json`
- **Request Body**:

  ```json
  {
    "raw_text": "NGUYEN VAN A\nSoftware Engineer\n...",
    "source_file_name": "resume_nguyenvana.pdf"
  }
  ```

- **Response**: `200 OK`

  ```json
  {
    "structured_by": "PRIMARY",
    "model_used": "qwen2.5-7b-instruct",
    "cv_data": {
      "personal_info": {
        "full_name": "Nguyen Van A",
        "email": "vana@example.com",
        "phone": "+84901234567",
        "location": "Ho Chi Minh City",
        "github_url": "https://github.com/nguyenvana",
        "linkedin_url": "https://linkedin.com/in/nguyenvana"
      },
      "professional_summary": "Software Engineer with 3 years of experience in Java Spring Boot...",
      "skills": ["Java", "Spring Boot", "PostgreSQL", "Docker"],
      "work_experience": [
        {
          "company": "Tech Corp",
          "position": "Backend Developer",
          "start_date": "2021-01",
          "end_date": "2023-12",
          "description": "Developed microservices using Spring Boot..."
        }
      ],
      "projects": [
        {
          "name": "E-Commerce System",
          "role": "Lead Backend",
          "description": "Built payment integration module..."
        }
      ],
      "education": [
        {
          "institution": "University of Technology",
          "degree": "Bachelor of Computer Science",
          "graduation_year": 2021
        }
      ],
      "certifications": ["AWS Certified Solutions Architect Associate"],
      "languages": ["Vietnamese", "English"]
    }
  }
  ```

### 1.3. Taxonomy Normalization (Phase 4)

- **Endpoint**: `POST /internal/ai/taxonomy/normalize-skills`
- **Content-Type**: `application/json`
- **Request Body**:

  ```json
  {
    "skills": ["Spring Boot", "reactjs", "lập trình java", "k8s"]
  }
  ```

- **Response**: `200 OK`

  ```json
  {
    "normalized_skills": [
      {
        "raw_name": "Spring Boot",
        "canonical_id": "SKILL_JAVA_SPRING_BOOT",
        "canonical_name": "Spring Boot",
        "match_type": "EXACT",
        "confidence": 1.0
      },
      {
        "raw_name": "reactjs",
        "canonical_id": "SKILL_FRONTEND_REACT",
        "canonical_name": "React.js",
        "match_type": "ALIAS",
        "confidence": 0.98
      },
      {
        "raw_name": "lập trình java",
        "canonical_id": "SKILL_PROG_JAVA",
        "canonical_name": "Java",
        "match_type": "ALIAS",
        "confidence": 0.95
      },
      {
        "raw_name": "k8s",
        "canonical_id": "SKILL_DEVOPS_KUBERNETES",
        "canonical_name": "Kubernetes",
        "match_type": "ALIAS",
        "confidence": 0.95
      }
    ]
  }
  ```

### 1.4. Semantic Embedding Comparison (Phase 5)

- **Endpoint**: `POST /internal/ai/matching/semantic-compare`
- **Content-Type**: `application/json`
- **Request Body**:

  ```json
  {
    "candidate_text_chunks": {
      "summary": "Software Engineer with 3 years...",
      "experience": "Tech Corp Backend Developer Spring Boot...",
      "projects": "E-Commerce System payment integration..."
    },
    "jd_text_chunks": {
      "overview": "We are seeking a Senior Java Backend Developer...",
      "requirements": "3+ years of Java, Spring Boot, Microservices...",
      "responsibilities": "Design and maintain high-throughput APIs..."
    }
  }
  ```

- **Response**: `200 OK`

  ```json
  {
    "similarity_scores": {
      "overall_similarity": 0.84,
      "experience_similarity": 0.88,
      "project_similarity": 0.81
    }
  }
  ```

### 1.5. LLM Score Explanation (Phase 6)

- **Endpoint**: `POST /internal/ai/matching/explain-score`
- **Content-Type**: `application/json`
- **Request Body**:

  ```json
  {
    "overall_score": 82.5,
    "score_breakdown": {
      "required_skills_score": 85.0,
      "preferred_skills_score": 70.0,
      "experience_score": 90.0,
      "project_score": 80.0,
      "education_score": 100.0
    },
    "reason_codes": [
      "REQ_SKILLS_STRONG_ALIGNMENT",
      "EXPERIENCE_SENIORITY_MATCHED",
      "MISSING_PREFERRED_SKILL_KAFKA"
    ],
    "target_job_title": "Senior Java Developer"
  }
  ```

- **Response**: `200 OK`

  ```json
  {
    "explanation_markdown": "Ứng viên đạt **82.5/100** điểm phù hợp cho vị trí **Senior Java Developer**.\n\n- **Điểm mạnh**: Kinh nghiệm làm việc thực tế với Java và Spring Boot hoàn toàn đáp ứng yêu cầu kỹ năng cốt lõi (85/100).\n- **Điểm cần cải thiện**: Hồ sơ chưa thể hiện kỹ năng Kafka - một trong các kỹ năng ưu tiên của dự án."
  }
  ```

---

## 2. Public Candidate & Recruiter APIs (`/api/v1/*`)

Các endpoint này yêu cầu xác thực JWT qua header `Authorization: Bearer <JWT_TOKEN>`. Phân quyền theo vai trò (`ROLE_CANDIDATE`, `ROLE_RECRUITER`, `ROLE_ADMIN`).

### 2.0. Public Job Details and Recruiter Job Access

- `GET /api/v1/jobs/{id}` is public and returns only a non-draft job (`PUBLISHED` or `CLOSED`) whose company is not suspended. Draft jobs and jobs belonging to suspended companies are not exposed through this endpoint.
- `GET /api/v1/recruiter/jobs/{id}` requires recruiter authorization and verifies that the posting belongs to the recruiter's company. Recruiter pages use this endpoint to read their own draft, published, or closed jobs.
- Public job responses contain recruiter-authored descriptions and requirements, plus supported job fields such as industry, work arrangement, location, and salary terms. Missing values remain absent/null; the public page must not synthesize responsibilities, benefits, or matching results.

### 2.1. Candidate Profile Management

#### `POST /api/v1/candidate/cv/upload`

- **Role**: `CANDIDATE`
- **Description**: Upload file CV gốc, kích hoạt extraction & LLM structuring, tạo hồ sơ trạng thái `DRAFT`. File CV gốc là artifact đầu vào bất biến phục vụ truy vết và kiểm toán. Việc người dùng chỉnh structured profile không được ghi đè file gốc.
- **Request**: Multipart file (`file`).
- **Response**: `201 Created`

  ```json
  {
    "cv_id": "cv_987654",
    "profile_id": "prof_987654",
    "status": "DRAFT",
    "original_cv_file_url": "/api/v1/files/cv/cv_987654.pdf",
    "created_at": "2026-09-28T12:00:00Z"
  }
  ```

#### `PATCH /api/v1/candidate/cvs/{id}/metadata`
- **Role**: `CANDIDATE`
- **Description**: Cập nhật metadata hiển thị của card CV trong thư viện. Endpoint này chỉ đổi tiêu đề card; không sửa nội dung draft, file gốc, trạng thái xác nhận hoặc bất kỳ CV version nào.
- **Request Body**:

  ```json
  { "title": "Backend Engineer CV" }
  ```
- **Validation**: `title` bắt buộc, sau khi trim không được rỗng và tối đa 255 ký tự.
- **Response**: `200 OK` với `CVResponse` đã cập nhật. Candidate chỉ được sửa CV thuộc sở hữu của mình.

#### `GET /api/v1/candidate/cvs/{id}/draft`

- **Role**: `CANDIDATE`
- **Description**: Lấy dữ liệu bản nháp CV (DRAFT) để ứng viên review và chỉnh sửa. Khởi tạo từ extraction snapshot (AI structured JSON) và bảo toàn tính bất biến của file gốc và raw text.
- **Response**: `200 OK`

  ```json
  {
    "cv_id": "cv_987654",
    "profile_id": "prof_987654",
    "version_id": "ver_123456",
    "version_number": 1,
    "title": "Resume Nguyen Van A v1.0",
    "status": "DRAFT",
    "schema_version": "2.0",
    "confirmed_at": null,
    "personal_info": {
      "full_name": { "value": "Nguyen Van A", "origin": "CV_EXTRACTED" },
      "email": { "value": "vana@example.com", "origin": "CV_EXTRACTED" },
      "phone": { "value": "0901234567", "origin": "CV_EXTRACTED" },
      "location": { "value": "Ho Chi Minh City", "origin": "CV_EXTRACTED" },
      "headline": { "value": "Backend Engineer", "origin": "CV_EXTRACTED" },
      "github_url": { "value": "https://github.com/nguyenvana", "origin": "CV_EXTRACTED" },
      "linkedin_url": { "value": "https://linkedin.com/in/nguyenvana", "origin": "CV_EXTRACTED" },
      "portfolio_url": { "value": null, "origin": "USER_ADDED" }
    },
    "summary": {
      "content": { "value": "<p>Software Engineer with 3+ years experience in <strong>Java</strong>.</p>", "origin": "CV_EXTRACTED" }
    },
    "skills": [
      { "name": "Java", "canonical_id": "SKILL_JAVA", "category": "BACKEND", "is_custom": false, "origin": "CV_EXTRACTED", "verified": true }
    ],
    "work_experience": [
      {
        "id": "e2a0cfbf-1cb7-47b2-be22-dfb8df2eead5",
        "company": "Tech Corp",
        "role": "Backend Developer",
        "position": "Backend Developer",
        "start_date": "2021-01",
        "end_date": "2023-12",
        "is_current": false,
        "description": "<p>Developed microservices using <strong>Spring Boot</strong>.</p>",
        "technologies": ["Java", "Spring Boot"],
        "origin": "CV_EXTRACTED"
      }
    ],
    "projects": [
      {
        "id": "5fa2dc10-449e-436f-b148-356ba3a7d4a2",
        "name": "E-Commerce System",
        "role": "Lead Backend",
        "description": "<p>Architected order processing module.</p>",
        "project_url": "https://github.com/nguyenvana/ecommerce",
        "tech_stack": ["Java", "PostgreSQL"],
        "origin": "CV_EXTRACTED"
      }
    ],
    "education": [
      {
        "id": "7ac15b49-b682-411a-bd8a-b8cb79344161",
        "institution": "University of Technology",
        "degree": "Bachelor of Computer Science",
        "field_of_study": "Software Engineering",
        "start_year": 2017,
        "end_year": 2021,
        "gpa": 8.3,
        "gpa_scale": 10.0,
        "gpa_display": "8.3/10",
        "description": "",
        "origin": "CV_EXTRACTED"
      }
    ],
    "certifications": [
      {
        "id": "3be5b072-b7e1-4509-9ca3-4886616ea4f9",
        "name": "AWS Certified Solutions Architect",
        "issuer": "Amazon Web Services",
        "issue_date": "2022-05",
        "expiry_date": "2025-05",
        "credential_id": "AWS-123456",
        "credential_url": "https://aws.amazon.com/verify",
        "attachment": {
          "id": "att_111",
          "file_name": "aws_cert.pdf",
          "file_size": 245100,
          "file_type": "application/pdf",
          "status": "UNVERIFIED"
        },
        "origin": "CV_EXTRACTED"
      }
    ],
    "languages": [
      {
        "id": "87b92fcb-a45b-4ec2-9e8c-529a6fb586ee",
        "language": "English",
        "proficiency": "Professional Working (IELTS 7.5)",
        "score": "7.5",
        "attachment": null,
        "origin": "CV_EXTRACTED"
      }
    ],
    "links": {
      "github_url": "https://github.com/nguyenvana",
      "linkedin_url": "https://linkedin.com/in/nguyenvana"
    }
  }
  ```

#### `PUT /api/v1/candidate/cvs/{id}/draft`

- **Role**: `CANDIDATE`
- **Description**: Lưu bản nháp đã chỉnh sửa của CV. Cho phép thêm, sửa, xóa các card lặp, chip kỹ năng, định dạng rich text, thông tin GPA. Không làm thay đổi file CV gốc hay raw text snapshot. Origin được backend phân giải tự động (`CV_EXTRACTED` cho trường chưa sửa, `USER_EDITED` cho trường sửa, `USER_ADDED` cho phần tử tạo mới).
- **Request Body**: Tương đương cấu trúc của `CVDraftResponse`.
- **Response**: `200 OK` (trả về `CVDraftResponse` đã cập nhật).

#### `POST /api/v1/candidate/cvs/{cvId}/confirm`

- **Role**: `CANDIDATE`
- **Description**: Ứng viên cam kết và xác nhận toàn bộ thông tin hồ sơ cho CV cụ thể (`cvId`). Chuyển trạng thái hồ sơ sang `CONFIRMED`. Dữ liệu xác nhận này trở thành Confirmed Profile chính thức phục vụ đối sánh JD–CV.
- **Response**: `200 OK`

  ```json
  {
    "cv_id": "cv_987654",
    "profile_id": "prof_987654",
    "status": "CONFIRMED",
    "confirmed_at": "2026-09-28T12:15:00Z"
  }
  ```

#### `GET /api/v1/taxonomy/skills/search`

- **Role**: `CANDIDATE | RECRUITER | PUBLIC`
- **Description**: Tìm kiếm kỹ năng chuẩn từ từ điển Taxonomy thật trong database phục vụ autocomplete (debounce 250-350ms).
- **Query Params**: `query` (chuỗi tìm kiếm), `limit` (mặc định 10, tối đa 30).
- **Response**: `200 OK`

  ```json
  {
    "query": "jav",
    "total": 2,
    "skills": [
      {
        "id": "s_java",
        "canonical_name": "Java",
        "normalized_name": "java",
        "category": "BACKEND",
        "description": "Java programming language",
        "is_custom": false
      },
      {
        "id": "s_javascript",
        "canonical_name": "JavaScript",
        "normalized_name": "javascript",
        "category": "FRONTEND",
        "description": "JavaScript language",
        "is_custom": false
      }
    ]
  }
  ```

#### `POST /api/v1/candidate/cvs/{cvId}/attachments`

- **Role**: `CANDIDATE`
- **Description**: Tải lên tài liệu minh chứng (PDF, PNG, JPG/JPEG <= 10MB) đính kèm cho từng chứng chỉ hoặc ngoại ngữ. Trạng thái minh chứng mặc định là `UPLOADED / UNVERIFIED`. Item ID phải là UUID hợp lệ đã tồn tại trong bản nháp.
- **Content-Type**: `multipart/form-data`
- **Form Data**:
  - `file`: MultipartFile
  - `itemType`: `CERTIFICATION | LANGUAGE`
  - `itemId`: UUID của chứng chỉ hoặc ngoại ngữ trong bản nháp (ví dụ: `3be5b072-b7e1-4509-9ca3-4886616ea4f9`)
- **Response Codes**:
  - `201 Created`: Upload và liên kết thành công.
  - `400 Bad Request`: `itemId` không phải UUID hợp lệ (`INVALID_ITEM_ID`).
  - `403 Forbidden`: Ứng viên không sở hữu CV.
  - `404 Not Found`: CV không tồn tại hoặc `itemId` không tồn tại trong bản nháp (`ITEM_NOT_FOUND`).
  - `413 Payload Too Large`: Dung lượng file vượt quá giới hạn cho phép.
  - `415 Unsupported Media Type`: Định dạng file không được hỗ trợ.
- **Response**: `201 Created`

  ```json
  {
    "attachment_id": "att_111",
    "item_type": "CERTIFICATION",
    "item_id": "3be5b072-b7e1-4509-9ca3-4886616ea4f9",
    "file_name": "aws_certificate.pdf",
    "file_size": 245100,
    "file_type": "application/pdf",
    "status": "UNVERIFIED",
    "preview_url": "/api/v1/candidate/cvs/cv_987654/attachments/att_111",
    "created_at": "2026-10-01T12:00:00Z"
  }
  ```

#### `GET /api/v1/candidate/cvs/{cvId}/attachments/{attachmentId}`

- **Role**: `CANDIDATE | RECRUITER`
- **Description**: Xem nhanh (preview ảnh / inline PDF) hoặc tải xuống file minh chứng đính kèm. Yêu cầu kiểm tra quyền sở hữu candidate ownership.
- **Response**: `200 OK` (Binary stream kèm `Content-Type`, `Content-Disposition: inline`).

#### `DELETE /api/v1/candidate/cvs/{cvId}/attachments/{attachmentId}`

- **Role**: `CANDIDATE`
- **Description**: Xóa file minh chứng đính kèm khi hồ sơ còn ở trạng thái DRAFT.
- **Response**: `200 OK`

---

### 2.2. Matching & Gap Analysis

#### `POST /api/v1/candidate/match/{jobId}`

- **Role**: `CANDIDATE`
- **Description**: Kích hoạt đối sánh ngữ nghĩa và tính điểm toán học giữa hồ sơ đã `CONFIRMED` của ứng viên và JD đích. (Báo lỗi `400 Bad Request` nếu hồ sơ đang ở trạng thái `DRAFT`).
- **Response**: `200 OK`

  ```json
  {
    "match_id": "match_112233",
    "job_id": "job_456",
    "match_score": 82.5,
    "score_breakdown": {
      "required_skills_score": 85.0,
      "preferred_skills_score": 70.0,
      "experience_score": 90.0,
      "project_score": 80.0,
      "education_score": 100.0
    },
    "reason_codes": [
      "REQ_SKILLS_STRONG_ALIGNMENT",
      "EXPERIENCE_SENIORITY_MATCHED"
    ],
    "explanation": "Ứng viên đạt 82.5/100 điểm...",
    "github_evidence": {
      "status": "VERIFIED",
      "confidence": "HIGH",
      "verified_skills": ["Java", "Spring Boot"]
    }
  }
  ```

#### `GET /api/v1/candidate/match/{jobId}/gap-analysis`

- **Role**: `CANDIDATE`
- **Description**: Trả về ma trận khoảng cách kỹ năng (5 nhóm) và lộ trình gợi ý phát triển kỹ năng cho JD này.
- **Response**: `200 OK`

  ```json
  {
    "job_id": "job_456",
    "gap_matrix": {
      "met_skills": ["Java", "Spring Boot", "PostgreSQL"],
      "missing_mandatory_skills": ["Docker"],
      "missing_preferred_skills": ["Kafka", "Redis"],
      "related_skills_to_learn": ["Kubernetes", "gRPC"],
      "evidence_missing_skills": ["AWS"]
    },
    "learning_roadmap": {
      "estimated_weeks": 6,
      "milestones": [
        {
          "week": "1-2",
          "focus": "Containerization & Docker",
          "tasks": ["Học Dockerfile, Docker Compose", "Đóng gói ứng dụng Spring Boot hiện tại"]
        },
        {
          "week": "3-4",
          "focus": "Message Queue với Apache Kafka",
          "tasks": ["Tích hợp Spring Cloud Stream với Kafka"]
        }
      ]
    }
  }
  ```

---

### 2.3. Recruiter Review & Decision

#### `GET /api/v1/recruiter/jobs/{jobId}/applications`

- **Role**: `RECRUITER`
- **Description**: Lấy danh sách ứng viên đã nộp/được đối sánh cho JD, xếp hạng theo `match_score` tất định giảm dần.
- **Response**: `200 OK`

  ```json
  {
    "job_id": "job_456",
    "total_applicants": 25,
    "applications": [
      {
        "application_id": "app_001",
        "candidate_id": "cand_123",
        "candidate_name": "Nguyen Van A",
        "match_score": 82.5,
        "github_confidence": "HIGH",
        "status": "APPLIED | SHORTLISTED | INTERVIEW_SCHEDULED | REJECTED",
        "created_at": "2026-09-28T12:20:00Z"
      }
    ]
  }
  ```

#### `GET /api/v1/recruiter/applications/{id}/audit`

- **Role**: `RECRUITER`
- **Description**: Xem toàn bộ bằng chứng kiểm toán (Audit Trail) của một đơn ứng tuyển: CV gốc, dữ liệu trích xuất, chỉnh sửa của người dùng, bằng chứng GitHub, bảng điểm và lý do.
- **Response**: `200 OK`

#### `POST /api/v1/recruiter/applications/{id}/decision`

- **Role**: `RECRUITER`
- **Description**: Nhà tuyển dụng đưa ra quyết định cuối cùng (Human Decision).
- **Request Body**:

  ```json
  {
    "decision": "SHORTLIST | INTERVIEW_SCHEDULE | REJECT",
    "notes": "Ứng viên có kỹ năng Spring Boot vững, GitHub repo minh chứng rõ ràng.",
    "interview_date": "2026-10-05T09:00:00Z"
  }
  ```

- **Response**: `200 OK`

  ```json
  {
    "application_id": "app_001",
    "new_status": "INTERVIEW_SCHEDULED",
    "decided_by": "recruiter_456",
    "decided_at": "2026-09-28T12:30:00Z"
  }
  ```

---

## Implementation addendum — OAuth and salary (21/10/2026)

### OAuth endpoints

- `GET /api/v1/auth/oauth/{google|github}/start?next=/candidate` redirects to the provider authorization endpoint. `next` is accepted only as a safe internal path. Backend OAuth client secrets never enter frontend configuration.
- Callbacks: `GET /api/v1/auth/oauth/google/callback` and `GET /api/v1/auth/oauth/github/callback`.
- The backend stores a SHA-256 hash of one-use state, a PKCE verifier, nonce, expiry, and optional authenticated account-link target. Callback consumes state once. Google ID tokens are checked against Google JWKS (RS256), issuer, audience, expiry and nonce; Google email must be verified.
- A successful login redirects with a short-lived, single-use exchange ticket. `POST /api/v1/auth/oauth/exchange` accepts `{ "ticket": "..." }` and returns the application's existing `JwtResponse`. The ticket expires after 60 seconds; application access/refresh tokens are returned only in the POST response.
- `POST /api/v1/auth/oauth/{google|github}/link` requires an authenticated application JWT. Existing provider identities cannot be rebound to another MidCV account. Google/GitHub sign-in also supports owner-approved automatic linking when provider-verified email matches an active, verified local Candidate/HR account without another identity already linked for that provider.
- `GET /api/v1/auth/oauth/github/connection` requires an authenticated application JWT and reports ownership linkage plus `PUBLIC_PROFILE_ONLY` scan scope. No private-repository scope is requested.
- New identities redirect to `/oauth/complete` before creating an account. `POST /api/v1/auth/oauth/registration-profile` accepts `{ "ticket": "..." }` and returns provider `email`, `fullName`, `emailVerified` and `provider` with `Cache-Control: no-store`. Pending tickets expire after ten minutes.
- `POST /api/v1/auth/oauth/complete` accepts `{ "ticket": "...", "email": "...", "fullName": "...", "role": "CANDIDATE|HR", "companyName": "..." }`. HR requires a company name and starts with company verification PENDING. Provider-verified email is pinned server-side; client input cannot replace it. For verified identities, returns `status: READY` and a one-use login exchange `ticket`. Missing/unverified provider email returns `EMAIL_VERIFICATION_REQUIRED`; login remains unavailable until MidCV verification.

Provider identity is stored by `(provider, provider_subject)`, not email. New users explicitly choose Candidate or HR; provider data never assigns roles. ADMIN self-registration and automatic email-based ADMIN linking are rejected. Existing users retain their role, profile and company. Approved verified-email automatic linking creates the same short-lived exchange ticket as a linked-user login and requires no second MidCV password. Other cases retain explicit authenticated linking or verification requirements. Only provider profile/name/email are requested, not mailbox contents. Unconfigured start requests redirect to the login page with a sanitized error. OIDC public keys are cached for five minutes; cache misses/key rotation use a bounded retry of the safe key GET, never an unverified-token fallback.

### Job salary representation

`minSalary` and `maxSalary` remain JSON decimal numbers backed by PostgreSQL `DECIMAL(12,2)`. Requests accept `salaryCurrency` from `VND`, `USD`, `EUR`, `GBP`, `JPY`, `CNY`, `KRW`, `SGD`, `AUD`, `CAD`; responses include that ISO code and `salaryPeriod: "MONTH"`. Currency and period are independent. Existing records remain numerically unchanged and are migrated as VND/month. Missing values are `null`; zero is numeric zero. `salaryNegotiable: true` requires both amounts to be null; otherwise an empty range means undisclosed. Negative and inverted ranges are rejected. No exchange-rate conversion or cross-currency numeric filtering/comparison occurs.

## Inbox & account workspace — 27/10/2026

The authenticated `/api/v1/inbox` extension, ownership rules, transactional notifications, application-scoped chat, account preferences and SMTP outbox are specified in [INBOX_ACCOUNT_EXTENSION_20261027.md](INBOX_ACCOUNT_EXTENSION_20261027.md). Existing CV/matching/OAuth contracts above remain unchanged.

## Business hardening addendum — 31/10/2026

- `GET /api/v1/jobs` thêm literal `query` và `location`, lọc trước phân trang.
- `DELETE /api/v1/jobs/{id}` chỉ HR sở hữu được xóa DRAFT; job đã đăng cần close.
- Job request/response thêm `responsibilities: string[]`, giữ description và salary currency.
- `GET /api/v1/admin/users` hợp nhất phân trang với `role`, `accountStatus`, `query`.
- Quyết định đơn nhận thêm `expectedStatus` tùy chọn; stale trả 409.
- Evidence read chia sẻ cho owner/HR có snapshot đúng công ty/Admin, writes chỉ candidate DRAFT.
  Attachment bị thay/xóa nhưng còn trong application snapshot được giữ dưới dạng retired history.
- `GET /api/v1/admin/ai-settings/runtime` trả backend scope, trace model gần nhất và worker loaded-config.
  Backend settings không thay worker environment. Worker `GET /internal/ai/runtime-config` không trả key.
- Chat retry cùng clientId nhưng khác body trả 409; same-body retry giữ message ID cũ.

Ma trận quyền và nghiệm thu thật: [BUSINESS_TASKS_20261031.md](BUSINESS_TASKS_20261031.md).


## Bổ sung nâng cấp sản phẩm — 04/11/2026

Phạm vi, API và bằng chứng kiểm thử của nâng cấp giao diện/nghiệp vụ được ghi tại [product-upgrade/IMPLEMENTATION_AND_ACCEPTANCE.md](product-upgrade/IMPLEMENTATION_AND_ACCEPTANCE.md) và [product-upgrade/API_ADDITIONS.md](product-upgrade/API_ADDITIONS.md). Bằng chứng này không thay thế nghiệm thu chất lượng LLM/OCR/GitHub của các phase trước.

## Bổ sung OAuth LinkedIn và phiên trình duyệt

LinkedIn dùng cùng các route OAuth start/callback/link. /oauth/complete cũng nhận ticket từ LinkedIn khi thiếu email đã xác minh. Với X-MidCV-Session: cookie và Origin frontend được phép, login/refresh/oauth exchange trả access token và ghi refresh cookie HttpOnly. Refresh trình duyệt đọc cookie và logout thu hồi phiên rồi xóa cookie. Client không gửi header này tiếp tục dùng refresh token qua JSON.

### Provider configuration

Public job responses include `aiScreeningAvailable`, computed with the same posting eligibility rule as backend AI access checks (including legacy postings). Candidate Quick Apply shows an optional fit preview only when this flag is explicitly `true`. Submitting without viewing the preview still queues employer AI matching for an eligible posting. There is no candidate consent checkbox or consent authorization gate. Legacy `aiAnalysisConsent` fields remain for compatibility/audit and never determine dispatch, scoring, ranking or report access. Normal submission remains available without an AI package. Backend ownership, revision, withdrawal, tenant and package checks remain mandatory. Preview creates no application; submitted applications pin CV/JD and scoring policy snapshots. Candidate reports and optional skill-gap/roadmap use those snapshots; recommendations never modify CV data.

Chat and embeddings use the configured provider APIs. See [LLM Provider setup](LLM_PROVIDER_SETUP.md). Quick Apply accepts optional expectedCvVersionId and expectedJobRevision from the preview. HTTP 409 reports a changed input before saving the application.
