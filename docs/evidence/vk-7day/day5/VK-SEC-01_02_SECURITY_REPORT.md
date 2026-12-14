# VK-SEC-01 & VK-SEC-02 — Security Verification Report

- **Ngày kiểm thử:** 2026-12-09 (Asia/Ho_Chi_Minh)
- **Phạm vi:** API Authorization/RBAC/IDOR/Upload/Suspension (`VK-SEC-01`), Session/Token Lifecycle/Redaction/Worker Isolation (`VK-SEC-02`).

## 1. Kết quả kiểm thử Backend (`VK-SEC-01`) — 56/56 PASS
Lệnh chạy:
```powershell
cd backend
mvn "-Dtest=SpringSecurityRbacAndMultiTenantIntegrationTest,StrictRoleSeparationSecurityTest,RecruiterSecurityOwnershipTest,FailureInjectionAndSecurityTest,SuspensionSecurityEnforcementIntegrationTest,AdminModerationApiIntegrationTest,CVOwnershipTest,CvUploadFilenameValidationTest,ProductionSecretGuardTest" test
```
- `AdminModerationApiIntegrationTest`: **11/11 PASS**
- `CvUploadFilenameValidationTest`: **3/3 PASS** (kiểm tra đường dẫn & tên tệp upload)
- `CVOwnershipTest`: **6/6 PASS** (quyền sở hữu CV giữa Candidate A & B)
- `FailureInjectionAndSecurityTest`: **2/2 PASS**
- `ProductionSecretGuardTest`: **1/1 PASS**
- `RecruiterSecurityOwnershipTest`: **1/1 PASS**
- `SpringSecurityRbacAndMultiTenantIntegrationTest`: **16/16 PASS** (Cross-tenant IDOR HR A vs HR B, Candidate A vs B trả `ACCESS_DENIED`)
- `StrictRoleSeparationSecurityTest`: **10/10 PASS** (tách biệt quyền Candidate / Recruiter / Admin)
- `SuspensionSecurityEnforcementIntegrationTest`: **6/6 PASS** (chặn thao tác tài khoản/doanh nghiệp bị đình chỉ)

## 2. Kết quả kiểm thử Session & Auth (`VK-SEC-02`) — 32/32 PASS
Lệnh chạy:
```powershell
cd backend
mvn "-Dtest=AuthServiceTest,AuthTokenLifecycleTest,BrowserRefreshHttpContractTest,BrowserSessionCookiesTest,JwtAuthenticationFilterTest,AccountLifecycleIntegrationTest" test
```
- `AccountLifecycleIntegrationTest`: **5/5 PASS**
- `AuthTokenLifecycleTest`: **7/7 PASS** (access token hết hạn, refresh token rotation, reuse detection, logout, password reset invalidation)
- `BrowserRefreshHttpContractTest`: **2/2 PASS** (kiểm tra origin cookie/refresh)
- `BrowserSessionCookiesTest`: **4/4 PASS**
- `AuthServiceTest`: **12/12 PASS**
- `JwtAuthenticationFilterTest`: **2/2 PASS**

## 3. Kết quả kiểm thử AI Worker Security & Redaction — 10/10 PASS
Lệnh chạy:
```powershell
cd ai-worker
.\.venv\Scripts\python.exe -m pytest tests/test_prompt_injection.py tests/test_security_redaction_and_prompt_boundary.py tests/test_reality_manipulation.py -v
```
- `test_prompt_injection.py`: **1/1 PASS** (cô lập untrusted document boundary)
- `test_security_redaction_and_prompt_boundary.py`: **3/3 PASS** (che credentials/PII trong log & lỗi API)
- `test_reality_manipulation.py`: **6/6 PASS**

## 4. Kiến trúc bảo mật AI Worker (`VK-SEC-02`)
- Theo `docker-compose.production.yml`, dịch vụ `ai-worker` **không expose port ra host**, chỉ lắng nghe trong mạng nội bộ `networks: [midcv]` (`http://ai-worker:8000/internal/ai`), đặt `ENABLE_DEV_AI_TEST_ENDPOINTS: "false"` và `security_opt: [no-new-privileges:true]`.
- **Ghi nhận kỹ thuật:** Tầng FastAPI của `ai-worker` hiện chưa bật shared-secret header middleware (`X-Internal-Token`), đang dựa vào Docker network isolation. Đề xuất giữ nguyên mô hình cô lập mạng trong docker-compose và có thể bổ sung `X-Internal-Token` ở vòng hardening sau nếu triển khai tách host.
