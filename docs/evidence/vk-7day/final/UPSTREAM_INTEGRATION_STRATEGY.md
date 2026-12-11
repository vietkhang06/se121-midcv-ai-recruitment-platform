# Chiến lược Tích hợp Upstream `origin/master` (An toàn cho cả VK & GK)

- **Nhánh làm việc hiện tại:** `feat/midcv-hr-demo-ai-rescore-admin-ui` (base `dbcf6f74963d4bd20bee53ac864ce6a3905c7391`)
- **Upstream `origin/master`:** `aea0de3` (`2` commit mới từ PR #68/#69: `212f6e3` và `aea0de3` — *fix(midcv): sửa lỗi Worker, thông báo AI và bổ sung menu Dịch vụ & Credit (#69)*)
- **Tình trạng divergence:** `2 ahead / 2 behind` (`git rev-list --left-right --count HEAD...origin/master`).

## 1. Các file trùng lặp có nguy cơ xung đột khi merge `origin/master`
Trong số các file `origin/master` thay đổi, có **4 file Backend** trùng với phần việc VK đã chỉnh sửa local:
1. `backend/src/main/java/com/platform/recruitment/application/ApplicationAiDispatch.java`
2. `backend/src/main/java/com/platform/recruitment/job/JobService.java`
3. `backend/src/main/java/com/platform/recruitment/matching/JobMatchingPolicyService.java`
4. `backend/src/main/java/com/platform/recruitment/product/HrDemoAiService.java`
*(Ngoài ra có `ai-worker/app/services/llm/openai_compatible_client.py` và `backend/src/main/resources/application.yml` ở phía upstream nhưng VK không sửa 2 file này ở local nên không xung đột.)*

## 2. Quy trình Tích hợp An toàn (Sau khi User duyệt Commit)
1. **Không** chạy `git pull --rebase` hay `git reset` trên working tree đang bẩn.
2. Thực hiện commit 4 nhóm thay đổi của VK theo `GIT_COMMIT_AND_PR_PLAN.md`.
3. Tạo nhánh tích hợp tạm (hoặc worktree riêng), chạy `git merge --no-ff origin/master`.
4. Nếu có conflict tại 4 file trên:
   - Giữ nguyên toàn bộ `frontend/**` từ `origin/master` (PR #69).
   - Ở `JobService.java` & `HrDemoAiService.java`: giữ interface `PublishedJobHook` của VK và logic publish mới của PR #69.
   - Ở `ApplicationAiDispatch.java`: giữ `implements PipelineApplicationDispatcher` + `BackgroundJobQueuePort` của VK và logic worker/thông báo AI mới của PR #69.
   - Ở `JobMatchingPolicyService.java`: giữ `findByJobId(UUID)` của VK.
5. Chạy lại `scripts/check_module_boundaries.py`, `mvn test`, `pytest -q` và bàn giao cho Gia Khang chạy Playwright E2E.
