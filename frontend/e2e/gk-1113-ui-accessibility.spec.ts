import { expect, test } from '@playwright/test';

// Controlled DTO fixtures prove UI behavior only; they do not certify live AI or API integration.
const envelope = (data: unknown) => ({ success: true, data });

test.describe('GK-UI-01/02 CV editor accessibility regression (API fixtures)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
      localStorage.setItem('midcv_lang', 'vi');
      localStorage.setItem('auth_user', JSON.stringify({ id: 'gk-ui-fixture', email: 'gk-ui@example.test', role: 'CANDIDATE', emailVerified: true }));
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
    });
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/candidate/cvs')) return route.fulfill({ json: envelope([{ id: 'gk-ui-cv', title: 'UI regression CV', status: 'DRAFT' }]) });
      if (path.endsWith('/draft')) return route.fulfill({ json: envelope({ title: 'UI regression CV', personal_info: { full_name: 'UI Fixture' }, skills: [], work_experience: [], projects: [], education: [], certifications: [], languages: [] }) });
      return route.fulfill({ json: envelope([]) });
    });
  });

  for (const width of [390, 768, 1440]) {
    test(`PDF action retains an accessible name and keyboard activation at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printRequested = 'true'; }; });
      await page.goto('/candidate/cvs/builder?edit=gk-ui-cv');
      await expect(page.getByLabel('Họ và tên', { exact: true })).toHaveValue('UI Fixture');
      const print = page.getByRole('button', { name: /In hoặc lưu CV thành PDF|Print or save CV as PDF/ });
      await expect(print).toBeVisible();
      await print.focus();
      await expect(print).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 2);
    });
  }
});

test.describe('GK-UI-01 Quick Apply keyboard and async states (API fixtures)', () => {
  for (const width of [390, 768, 1440]) {
    test(`loading/error/retry/empty, focus trap and Escape at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => {
        localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
        localStorage.setItem('midcv_lang', 'vi');
        localStorage.setItem('auth_user', JSON.stringify({ id: 'gk-ui-modal', role: 'CANDIDATE', emailVerified: true }));
        localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
      });
      let release!: () => void;
      const loading = new Promise<void>(resolve => { release = resolve; });
      let modalFetch = false;
      let cvMode: 'error' | 'empty' = 'error';
      const job = { id: 'gk-ui-job', title: 'UI keyboard fixture', companyName: 'Fixture', status: 'PUBLISHED', aiScreeningAvailable: true };
      await page.route('**/api/v1/**', async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/candidate/cvs')) {
          // Eligibility may be fetched more than once during hydration; open the modal explicitly.
          if (!modalFetch) return route.fulfill({ json: envelope([{ id: 'gk-ui-confirmed', title: 'Confirmed fixture', status: 'CONFIRMED' }]) });
          if (cvMode === 'error') {
            await loading;
            return route.fulfill({ status: 503, json: { success: false, message: 'Fixture service unavailable' } });
          }
          return route.fulfill({ json: envelope([]) });
        }
        return route.fulfill({ json: envelope(path.endsWith('/gk-ui-job') ? job : []) });
      });
      await page.goto('/jobs/gk-ui-job');
      const apply = page.getByRole('button', { name: 'Ứng tuyển', exact: true });
      await expect(apply).toBeEnabled();
      modalFetch = true;
      await apply.click();
      const dialog = page.getByRole('dialog', { name: 'Ứng tuyển', exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('status')).toContainText('Đang tải danh sách CV');
      release();
      await expect(dialog.getByRole('alert')).toContainText('Không tải được CV');
      const retry = dialog.getByRole('button', { name: 'Thử tải lại' });
      cvMode = 'empty';
      await retry.focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('link', { name: 'Tải lên, tạo hoặc xác nhận CV' })).toBeVisible();
      const controls = dialog.locator('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])').filter({ visible: true });
      await controls.last().focus();
      await page.keyboard.press('Tab');
      await expect(controls.first()).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(controls.last()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    });
  }
});

test('GK-UI-02 ranking preserves availability meaning instead of inventing a negative grade (API fixture)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
    localStorage.setItem('auth_user', JSON.stringify({ id: 'gk-factor-hr', role: 'RECRUITER', emailVerified: true }));
    localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    localStorage.setItem('midcv_lang', 'vi');
  });
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const send = (data: unknown) => route.fulfill({ json: envelope(data) });
    if (path.endsWith('/rankings')) return send([{ id: 'gk-result', applicationId: 'gk-factor-app', candidateName: 'Factor fixture', overallScore: 85, rank: 1, calculationStatus: 'PGVECTOR_READY', applicationStatus: 'SUBMITTED' }]);
    if (path.endsWith('/inspection')) return send({ applicationId: 'gk-factor-app', detailAccess: true, overallScore: 85, matchFactors: [
      { factorName: 'SKILL_REQUIRED', score: 100, status: 'AVAILABLE' },
      { factorName: 'EXPERIENCE', score: 0, status: 'NOT_APPLICABLE' },
      { factorName: 'FUTURE_FACTOR', score: 50, status: 'FUTURE_STATUS' },
      { factorName: 'SEMANTIC', score: null, status: 'NOT_AVAILABLE' },
    ] });
    if (path.endsWith('/gk-factor-job')) return send({ id: 'gk-factor-job', title: 'Factor status fixture', status: 'PUBLISHED' });
    return send([]);
  });
  await page.goto('/recruiter/jobs/gk-factor-job/ranking');
  await expect(page.getByText('Có dữ liệu (100%)', { exact: true })).toBeVisible();
  await expect(page.getByText('Không áp dụng (0%)', { exact: true })).toBeVisible();
  await expect(page.getByText('Chưa xác định (50%)', { exact: true })).toBeVisible();
  await expect(page.getByText('Chưa có dữ liệu (—)', { exact: true })).toBeVisible();
  await expect(page.getByText('Kỹ năng bắt buộc', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Yếu tố chưa xác định', { exact: true })).toBeVisible();
  await expect(page.getByText('Cần chú ý (100%)', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Chưa đủ dữ liệu để xác định mức đáp ứng kỹ năng bắt buộc.')).toBeVisible();
  await expect(page.getByText('Đã đáp ứng đầy đủ tất cả kỹ năng yêu cầu của bài đăng tuyển!')).toHaveCount(0);
});

test('GK-MATCH-03 unknown required skill stays neutral (API fixture)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
    localStorage.setItem('auth_user', JSON.stringify({ id: 'gk-skill-hr', role: 'RECRUITER', emailVerified: true }));
    localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    localStorage.setItem('midcv_lang', 'vi');
  });
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    const send = (data: unknown) => route.fulfill({ json: envelope(data) });
    if (path.endsWith('/rankings')) return send([{ applicationId: 'gk-skill-app', candidateName: 'Unknown skill fixture', overallScore: 85, rank: 1, calculationStatus: 'PGVECTOR_READY', applicationStatus: 'SUBMITTED' }]);
    if (path.endsWith('/inspection')) return send({ applicationId: 'gk-skill-app', detailAccess: true, overallScore: 85, requiredSkillsStatus: [{ skillName: 'Java', status: 'PENDING' }] });
    if (path.endsWith('/gk-skill-job')) return send({ id: 'gk-skill-job', title: 'Unknown skill JD', status: 'PUBLISHED' });
    return send([]);
  });
  await page.goto('/recruiter/jobs/gk-skill-job/ranking');
  await expect(page.getByText('Chưa đủ dữ liệu', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Còn thiếu', { exact: true })).toHaveCount(0);
});
