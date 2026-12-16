import { expect, test, type Page } from '@playwright/test';

const candidateInitScript = () => {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  window.localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
  window.localStorage.setItem('midcv_lang', 'vi');
  window.localStorage.setItem('auth_user', JSON.stringify({
    id: 'cand-motion-01',
    email: 'motion@example.com',
    fullName: 'Motion Candidate',
    role: 'CANDIDATE',
    emailVerified: true,
  }));
  window.localStorage.setItem('auth_token', `e30.${payload}.motion-signature`);

};

async function prepareCandidate(page: Page) {
  await page.addInitScript(candidateInitScript);
  for (const [path, data] of [
    ['suspensions/my-active', null],
    ['inbox/unread', { notifications: 0, messages: 0 }],
    ['inbox/account', {}],
    ['candidate/cvs/quota', { used: 1, limit: 5, canCreate: true }],
    ['auth/oauth/connections', []],
    ['processing/candidate/github/status', { syncStatus: 'NOT_LINKED' }],
    ['candidate/cvs/cv-motion-draft/versions', []],
    ['account/avatar', { fullName: 'Motion Candidate', emailVerified: true }],
  ] as const) {
    await page.route(`**/api/v1/${path}`, route => route.fulfill({ json: { success: true, data } }));
  }
}

async function openLogout(page: Page) {
  const accountMenu = page.getByRole('button', { name: /Menu tài khoản|Account menu/i });
  await accountMenu.click();
  await page.getByRole('button', { name: /^Đăng xuất$|^Sign out$/i }).click();
  return accountMenu;
}

test.describe('MidCV motion system', () => {
  test('page navigation uses forward, backward, and reduced-motion fallbacks', async ({ page }) => {
    await page.addInitScript(candidateInitScript);
    await page.goto('/');

    await page.getByRole('link', { name: /Xem tất cả|View all/i }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(page.locator('.motion-page')).toHaveAttribute('data-navigation-direction', 'forward');
    await expect(page.locator('.motion-page')).toHaveCSS('animation-duration', '0.72s');
    await expect(page.locator('.motion-page')).toHaveCSS('animation-delay', '0.06s');

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.motion-page')).toHaveAttribute('data-navigation-direction', 'backward');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goForward();
    const pageTransition = page.locator('.motion-page');
    await expect(pageTransition).toHaveAttribute('data-navigation-direction', 'forward');
    expect(await pageTransition.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
  });

  test('wheel input keeps moving through the smooth-scroll inertia window', async ({ page }) => {
    await page.addInitScript(candidateInitScript);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/lenis/);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 900);
    const immediate = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(120);
    const afterInertia = await page.evaluate(() => window.scrollY);

    expect(immediate).toBeGreaterThan(0);
    expect(afterInertia).toBeGreaterThan(immediate);
  });

  test('modal enters, traps focus, exits, and returns focus', async ({ page }) => {
    await prepareCandidate(page);
    await page.goto('/');

    const trigger = await openLogout(page);

    const dialog = page.getByRole('dialog', { name: /Xác Nhận Đăng Xuất/i });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-state', 'open');
    await expect(page.getByRole('button', { name: 'Đóng' })).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    const focusRemainsInside = await dialog.evaluate((node) => node.contains(document.activeElement));
    expect(focusRemainsInside).toBeTruthy();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('reduced motion removes transforms while content remains visible', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await prepareCandidate(page);
    await page.goto('/register?role=candidate');

    const firstReveal = page.locator('.motion-reveal').filter({
      has: page.getByRole('heading', { name: /Tạo tài khoản ứng viên|Create Candidate Account/i }),
    });
    await expect(firstReveal).toBeVisible();
    const style = await firstReveal.evaluate((node) => {
      const computed = getComputedStyle(node);
      return { opacity: computed.opacity, transform: computed.transform };
    });
    expect(style.opacity).toBe('1');
    expect(style.transform).toBe('none');

    await page.goto('/');
    await openLogout(page);
    const dialog = page.getByRole('dialog', { name: /Xác Nhận Đăng Xuất/i });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
  });

  test('content remains visible when JavaScript is disabled', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Tìm việc làm phù hợp với năng lực của bạn|Find jobs that match your skills/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Xem tất cả|View all/i }).filter({ visible: true })).toHaveAttribute('href', '/jobs');
    await context.close();
  });

  test('FAILED upload status stops processing motion and announces the real error', async ({ page }) => {
    await page.addInitScript(candidateInitScript);
    await page.route('**/api/v1/suspensions/my-active', route => route.fulfill({ json: { success: true, data: null } }));
    await page.route('**/api/v1/inbox/unread', route => route.fulfill({ json: { success: true, data: { notifications: 0, messages: 0 } } }));
    await page.route('**/api/v1/account/avatar', route => route.fulfill({ json: { success: true, data: { fullName: 'Motion Candidate', emailVerified: true } } }));
    await page.route('**/api/v1/candidate/cvs/quota', route => route.fulfill({
      json: { code: 'SUCCESS', data: { plan: 'STANDARD', currentCount: 0, maxLimit: 5, remainingSlots: 5, canUpload: true } },
    }));
    await page.route('**/api/v1/candidate/cvs', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'SUCCESS', data: [] }) });
    });
    await page.route('**/api/v1/candidate/cvs/upload', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SUCCESS',
          data: {
            id: 'cv-motion-failed',
            userId: 'cand-motion-01',
            title: 'Motion CV',
            targetIndustry: 'Technology',
            status: 'DRAFT',
            currentVersionNumber: 1,
            isDefault: false,
            versions: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }),
      });
    });
    await page.route('**/api/v1/candidate/cvs/cv-motion-failed/processing-status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SUCCESS',
          data: {
            status: 'FAILED',
            stage: 'EXTRACTION',
            progress: 31,
            message: 'Không thể đọc nội dung CV từ phản hồi xử lý thật.',
            errorCode: 'CV_TEXT_EXTRACTION_FAILED',
            correlationId: 'motion-correlation-01',
          },
        }),
      });
    });

    await page.goto('/candidate/cvs');
    await page.locator('#upload-cv-btn').click();
    const modal = page.getByTestId('cv-upload-modal');
    await modal.locator('#cv-file-modal-input').setInputFiles({
      name: 'motion.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 Motion test'),
    });
    await modal.locator('button[type="submit"]').click();

    await expect(modal.getByRole('alert')).toContainText('Không thể đọc nội dung CV từ phản hồi xử lý thật.', { timeout: 10_000 });
    await expect(modal.locator('.animate-spin')).toHaveCount(0);
    await expect(modal.getByText('motion-correlation-01')).toBeVisible();
  });

  test('confirmation success is gated by the real confirm request', async ({ page }) => {
    let confirmRequestCount = 0;

    await prepareCandidate(page);
    await page.route('**/api/v1/candidate/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SUCCESS',
          data: {
            id: 'cand-motion-01',
            fullName: 'Motion Candidate',
            phone: '0900000000',
            headline: 'Frontend Engineer',
            bio: 'Motion system verification profile.',
            targetIndustry: 'Technology',
            targetIndustries: ['Technology'],
            skills: ['React'],
            githubUrl: '',
            portfolioUrl: '',
          },
        }),
      });
    });
    await page.route('**/api/v1/candidate/cvs', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SUCCESS',
          data: [{
            id: 'cv-motion-draft',
            title: 'Motion CV',
            targetIndustry: 'Technology',
            creationPath: 'UPLOAD',
            isDefault: true,
            status: 'DRAFT',
            currentVersionNumber: 1,
            updatedAt: new Date().toISOString(),
            versions: [],
          }],
        }),
      });
    });
    await page.route('**/api/v1/candidate/cvs/cv-motion-draft/confirm', async (route) => {
      confirmRequestCount += 1;
      expect(route.request().method()).toBe('POST');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SUCCESS',
          data: {
            cv_id: 'cv-motion-draft',
            profile_id: 'cand-motion-01',
            status: 'CONFIRMED',
            confirmed_at: new Date().toISOString(),
          },
        }),
      });
    });

    await page.goto('/candidate/profile');
    await expect(page.getByText(/· Bản nháp/i)).toBeVisible();
    await expect(page.getByText(/Hồ sơ đã được xác nhận thành công/i)).toHaveCount(0);
    expect(confirmRequestCount).toBe(0);

    await page.getByRole('button', { name: /Xác Nhận Hồ Sơ/i }).click();

    await expect(page.getByText(/· Đã xác nhận/i)).toBeVisible();
    await expect(page.getByText(/Hồ sơ đã được xác nhận thành công/i)).toBeVisible();
    expect(confirmRequestCount).toBe(1);
  });

  test('landing motion has no hydration errors and keeps CLS within budget', async ({ page }) => {
    const browserErrors: string[] = [];
    page.on('pageerror', (error) => browserErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') browserErrors.push(message.text());
    });

    await page.addInitScript(() => {
      const motionWindow = window as Window & { __motionCls?: number };
      motionWindow.__motionCls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!shift.hadRecentInput) motionWindow.__motionCls = (motionWindow.__motionCls ?? 0) + (shift.value ?? 0);
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.addInitScript(candidateInitScript);
    await page.goto('/');
    await expect(page.locator('.motion-page')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(600);

    const cls = await page.evaluate(() => (window as Window & { __motionCls?: number }).__motionCls ?? 0);
    expect(cls).toBeLessThanOrEqual(0.1);
    const unexpectedRuntimeErrors = browserErrors.filter((message) => {
      if (/^\[API ERROR\] Network failure:/i.test(message)) return false;
      return /hydration|uncaught|typeerror|referenceerror/i.test(message);
    });
    expect(unexpectedRuntimeErrors).toEqual([]);
  });

  test('captures desktop/mobile and light/dark motion baselines', async ({ page }, testInfo) => {
    await page.addInitScript(candidateInitScript);
    const variants = [
      { name: 'desktop-light', width: 1280, height: 800, theme: 'light' },
      { name: 'desktop-dark', width: 1280, height: 800, theme: 'dark' },
      { name: 'mobile-light', width: 390, height: 844, theme: 'light' },
      { name: 'mobile-dark', width: 390, height: 844, theme: 'dark' },
    ] as const;

    for (const variant of variants) {
      await page.setViewportSize({ width: variant.width, height: variant.height });
      await page.goto('/');
      await page.evaluate((theme) => window.localStorage.setItem('midcv_theme', theme), variant.theme);
      await page.reload();
      await expect(page.locator('html')).toHaveClass(variant.theme === 'dark' ? /dark/ : /^(?!.*dark)/);
      await page.screenshot({ path: testInfo.outputPath(`motion-${variant.name}.png`), fullPage: true });
    }
  });
});
