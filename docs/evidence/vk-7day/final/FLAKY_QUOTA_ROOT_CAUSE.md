# Phân tích Nguyên nhân Gốc — `CandidateCvUploadQuotaIntegrationTest.testAdminCanUpdatePlanToPro_ElevatesQuotaTo5`

## 1. Triệu chứng quan sát
- Khi chạy riêng class `CandidateCvUploadQuotaIntegrationTest`: **13/13 PASS**.
- Khi chạy toàn bộ `mvn test` (649 tests trong cùng JVM Surefire):
  `CandidateCvUploadQuotaIntegrationTest.testAdminCanUpdatePlanToPro_ElevatesQuotaTo5:453` fail với:
  `AssertionFailedError: expected: <false> but was: <true>`.

## 2. Bằng chứng Root Cause từ Log Surefire (`task-3084.log`)
Trong lần chạy `mvn test` trước khi sửa:
1. Nhiều `@SpringBootTest` chạy trước `CandidateCvUploadQuotaIntegrationTest` (không tắt `app.worker-enabled`) được Spring TestContext cache giữ sống trong suốt vòng đời JVM, khiến các thread `[scheduling-1]` tiếp tục chạy `PipelineWorker.tick()` mỗi `1500 ms` trên cùng DB `airecruit_db`.
2. Mặc dù `CandidateCvUploadQuotaIntegrationTest` đã đặt `spring.task.scheduling.enabled=false` cho context của riêng mình, thread `[scheduling-1]` từ **context trước đó** vẫn đang chạy ngầm.
3. Ngay khi `testAdminCanUpdatePlanToPro_ElevatesQuotaTo5` tạo 3 CV (`79a93413-...`, `c9a7c112-...`, `6cbbfa6e-...`) cho user `57bc68c7-...`, thread `[scheduling-1]` của context trước đó đã claim job `79a93413-...`, gọi AI Worker `:8000` (không chạy), gặp `ResourceAccessException` và đánh dấu `cvs.status = 'FAILED'`.
4. Do `CVRepository.countActiveByCandidateId` lọc `AND (c.status IS NULL OR c.status != 'FAILED')`, số CV active tụt từ `3` xuống `2`, làm `cvService.getCVQuota(...).isCanUpload()` trả `true` thay vì `false`.

## 3. Khắc phục tối thiểu & an toàn
- Tạo `backend/src/test/resources/application.properties` đặt:
  ```properties
  app.worker-enabled=false
  midcv.worker-enabled=false
  ```
- Không sửa `application.yml` production/dev, không sửa `CVService.getCVQuota` hay `CVRepository`, không làm yếu bất kỳ assertion nào.
- Riêng `RealGitHubPipelineLiveIntegrationTest` (test live opt-in cần worker) được đặt `@SpringBootTest(properties = {"app.worker-enabled=true", "midcv.worker-enabled=true"})` để vẫn hoạt động khi bật live env.

## 4. Kết quả kiểm chứng sau sửa
- Chạy lặp **3 lần liên tiếp** (`AdminModerationApiIntegrationTest,SpringSecurityRbacAndMultiTenantIntegrationTest,CandidateCvUploadQuotaIntegrationTest`): **3/3 vòng đạt 40/40 PASS** (`0` fail, `0` error, `0` skipped).
