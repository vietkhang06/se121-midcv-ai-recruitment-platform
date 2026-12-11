# Đặc tả Sửa lỗi Frontend & Checklist Bàn giao cho Gia Khang

- **Đối chiếu trên nhánh tích hợp:** `integrate/vk-midcv-final-acceptance` @ `bc24617fbef741ba7cd5312c6edc753606765af6` (tương ứng `origin/master` `aea0de3`).
- **Kết quả kiểm tra hiện tại:**
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (`0` lỗi).
  - `npm run build` (`next build`): **PASS** (`52` routes).
  - `npm run lint` (`eslint`): **FAIL** — `55 problems (1 error, 54 warnings)`.

---

## 1. Lỗi ESLint chặn Build/CI cần Gia Khang xử lý
- **File:** `frontend/src/app/recruiter/profile/page.tsx:33:33`
- **Quy tắc vi phạm:** `react-hooks/set-state-in-effect`
- **Mã nguồn hiện tại (dòng 27–37):**
  ```tsx
  const [linkError, setLinkError] = useState('');
  ...
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.search);
    if (query.has('linkError')) setLinkError(vi ? '...' : '...');
    void fetchOAuthConnections().then(...)
      .catch(e => { if (active) setLinkError(...); });
    return () => { active = false; };
  }, [attempt, vi]);
  ```
- **Nguyên nhân:** Gọi `setLinkError(...)` đồng bộ trực tiếp bên trong thân `useEffect`.
- **Phương án sửa chuẩn React (không tắt rule ESLint, không dùng `setTimeout`):**
  - Tách lỗi từ query string thành **derived state** (không lưu vào `useState` bên trong `useEffect`):
    1. Đọc cờ `hasQueryLinkError` bằng `useSearchParams()?.has('linkError') ?? false` (bọc `<Suspense>` nếu Next.js yêu cầu khi prerender) **hoặc** khởi tạo lazy state `const [hasQueryLinkError] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('linkError'));`.
    2. Chỉ dùng `linkError` cho lỗi bất đồng bộ từ `fetchOAuthConnections()` / `beginOAuthLink()`.
    3. Tính thông báo hiển thị bằng biểu thức suy diễn:
       ```tsx
       const displayedLinkError =
         linkError ||
         (hasQueryLinkError
           ? (vi
               ? 'Liên kết chưa hoàn tất. Hãy thử lại; danh tính có thể đã thuộc tài khoản khác.'
               : 'Linking failed. Retry; this identity may belong to another account.')
           : '');
       ```
  - Cách này loại bỏ hoàn toàn `setState` đồng bộ trong `useEffect` và tự động cập nhật đúng ngôn ngữ `vi`/`en` khi đổi locale.

---

## 2. Checklist Nghiệm thu cần Gia Khang bàn giao để đóng `VK-REL-03` & `VK-DATA-01`
1. **Frontend Quality:**
   - `npm run lint` đạt `0 errors`.
   - `npm run typecheck` và `npm run build` đạt `0 errors`.
2. **Playwright E2E & Screenshots thực tế (trạng thái hiện tại đang `NOT_RUN`):**
   - Authentication & RBAC (Candidate / Recruiter / Admin).
   - CV upload, extraction review & CV builder.
   - Application submission & snapshot immutability.
   - Matching score, skill-gap UI & HR rescore / decision flows.
   - GitHub OAuth linkage states (`LINKED`, `UNVERIFIED`, `RATE_LIMITED`, `POLICY_DISABLED`).
   - Error / loading / empty states và bộ screenshot MidCV hiện hành.
3. **Dataset H4 (`VK-DATA-01`):**
   - Raw unlabeled samples, annotation instructions, case IDs, industry/language metadata, extraction field schema, ranking relevance labels và dataset provenance để Việt Khang gán nhãn độc lập trước khi đối soát & đóng băng hash.
4. **Final Acceptance Package:**
   - Final ZIP + SHA-256 manifest + xác nhận cùng Git revision.
