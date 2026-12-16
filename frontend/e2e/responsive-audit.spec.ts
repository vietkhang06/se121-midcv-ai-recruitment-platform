import { expect, test, type Page } from '@playwright/test';

const widths = [320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920];
const job = process.env.MIDCV_RESPONSIVE_JOB_ID;
const application = process.env.MIDCV_RESPONSIVE_APPLICATION_ID;
const roles = ['CANDIDATE', 'HR', 'ADMIN'] as const;
type Role = typeof roles[number];

async function login(page: Page, role: Role) {
  await page.goto('/login');
  await page.locator('#auth-login-email').fill(process.env[`MIDCV_RESPONSIVE_${role}_EMAIL`]!);
  await page.locator('#auth-login-password').fill(process.env.MIDCV_RESPONSIVE_PASSWORD!);
  const response = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/auth/login'));
  await page.locator('#auth-login-submit').click();
  expect((await response).status()).toBe(200);
  await page.waitForFunction(() => Boolean(localStorage.getItem('auth_token')));
}

async function visit(page: Page, route: string) {
  const response = await page.goto(route);
  expect(response?.status(), route).toBeLessThan(400);
  await expect(page).toHaveURL(url => url.pathname + url.search === route);
  await expect(page.locator('body')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function viewportFits(page: Page, route: string, width: number) {
  const geometry = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    contentWidth: document.documentElement.scrollWidth,
  }));
  expect.soft(geometry.contentWidth, `${route} at ${width}px`).toBeLessThanOrEqual(geometry.width + 1);
}

test('bảng xếp hạng đọc được và thao tác được trên 11 chiều rộng', async ({ page }, info) => {
  test.skip(!job || !process.env.MIDCV_RESPONSIVE_HR_EMAIL || !process.env.MIDCV_RESPONSIVE_PASSWORD, 'Cần fixture HR và JD thật.');
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'HR');
  await visit(page, '/recruiter/jobs/' + job + '/ranking');
  const region = page.getByRole('region', { name: /Danh sách ứng viên xếp hạng|Ranked candidates/ });
  const row = region.locator('tbody tr').first();
  await expect(row).toBeVisible({ timeout: 25000 });
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await row.scrollIntoViewIfNeeded();
    await viewportFits(page, 'ranking', width);
    const name = row.getByRole('link').first();
    const detail = row.getByRole('link', { name: /Xem Chi Tiết|View Details/i });
    const size = await name.boundingBox();
    expect(size?.width, `candidate name at ${width}px`).toBeGreaterThan(70);
    expect(size?.height, `candidate name at ${width}px`).toBeLessThan(95);
    await expect(detail).toBeVisible();
    if (width < 1024) {
      expect(await detail.boundingBox().then(box => box?.height)).toBeGreaterThanOrEqual(44);
      await expect(row.getByText(/Điểm tổng thể|Overall score/)).toBeVisible();
      await expect(row.getByText(/Kinh nghiệm|Experience/)).toBeVisible();
    } else {
      await expect(region.getByRole('columnheader', { name: /Ứng viên|Candidate/i })).toBeVisible();
    }
    await page.screenshot({ path: info.outputPath(`ranking-${width}.png`) });
    await detail.click({ trial: true });
  }
  await page.setViewportSize({ width: 320, height: 700 });
  const candidateName = row.getByRole('link').first();
  const originalName = await candidateName.innerText();
  await candidateName.evaluate(el => { el.textContent = 'Nguyễn '.repeat(8) + 'TenKhongKhoangTrang'.repeat(4); });
  await viewportFits(page, 'ranking tên dài', 320);
  await row.scrollIntoViewIfNeeded();
  const longName = await candidateName.boundingBox();
  const lineHeight = await candidateName.evaluate(el => Number.parseFloat(getComputedStyle(el).lineHeight));
  expect(longName?.width).toBeGreaterThan(145);
  expect(longName!.height / lineHeight).toBeLessThanOrEqual(7);
  await page.screenshot({ path: info.outputPath('ranking-long-name-320.png') });
  await candidateName.evaluate((el, name) => { el.textContent = name; }, originalName);
  const scoreFilter = page.getByRole('combobox', { name: /Điểm Overall tối thiểu|Minimum Overall Score/i });
  await scoreFilter.selectOption('90');
  await expect(region).toHaveCount(0);
  await scoreFilter.selectOption('0');
  await expect(row).toBeVisible();
  const compare = row.getByRole('button', { name: /So Sánh|Compare/i });
  await compare.click();
  await page.getByRole('button', { name: /So Sánh \(1|Compare \(1/i }).click();
  await expect(page.getByRole('dialog').last()).toBeVisible();
  await page.screenshot({ path: info.outputPath('ranking-compare-320.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.setItem('midcv_lang', 'en');
    localStorage.setItem('midcv_theme', 'dark');
    window.dispatchEvent(new Event('midcv:locale-change'));
    window.dispatchEvent(new Event('midcv:theme-change'));
  });
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(row.getByText('Required skills', { exact: true })).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('ranking-landscape-en-dark.png') });
  await page.setViewportSize({ width: 320, height: 700 });
  const detail = row.getByRole('link', { name: /Xem Chi Tiết|View Details/i });
  const href = await detail.getAttribute('href');
  expect(href).toContain('/recruiter/applications/');
  await detail.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/recruiter\/applications\//);
});

const roleRoutes: Record<Role, string[]> = {
  CANDIDATE: ['/candidate','/candidate/account','/candidate/account?tab=plan','/candidate/profile','/candidate/cvs','/candidate/cvs/builder','/candidate/applications','/candidate/messages','/candidate/notifications', ...(application ? ['/candidate/applications/'+application] : [])],
  HR: ['/recruiter','/recruiter/account','/recruiter/account?tab=plan','/recruiter/company','/recruiter/services','/recruiter/jobs','/recruiter/jobs/new','/recruiter/pipeline','/recruiter/candidates','/recruiter/analytics','/recruiter/campaigns','/recruiter/messages','/recruiter/notifications','/recruiter/profile', ...(job ? ['/recruiter/jobs/'+job,'/recruiter/jobs/'+job+'/edit','/recruiter/jobs/'+job+'/applications'] : []), ...(application ? ['/recruiter/applications/'+application] : [])],
  ADMIN: ['/admin','/admin/users','/admin/companies','/admin/ai-settings','/admin/moderation','/admin/billing','/admin/audit-logs','/admin/taxonomy','/admin/notifications','/admin/account'],
};

for (const role of roles) {
  test(`kiểm tra trang theo vai trò ${role} ở 320 và 1440 px`, async ({ page }, info) => {
    test.skip(!process.env[`MIDCV_RESPONSIVE_${role}_EMAIL`] || !process.env.MIDCV_RESPONSIVE_PASSWORD, 'Cần tài khoản thử nghiệm thật.');
    test.setTimeout(180_000);
    await login(page, role);
    for (const route of roleRoutes[role]) {
      await page.setViewportSize({ width: 320, height: 760 });
      await visit(page, route);
      await viewportFits(page, route, 320);
      await page.screenshot({ path: info.outputPath(route.slice(1).replace(/[^a-zA-Z0-9-]/g, '-') + '-320.png') });
      await page.setViewportSize({ width: 1440, height: 900 });
      await viewportFits(page, route, 1440);
    }
    if (role === 'CANDIDATE') {
      await page.setViewportSize({ width: 320, height: 620 });
      await visit(page, '/candidate/cvs');
      await page.locator('#upload-cv-btn').click();
      const upload = page.locator('#cv-upload-modal');
      await expect(upload.getByRole('button', { name: /Tải CV lên|Upload CV/i })).toBeDisabled();
      const box = await upload.boundingBox();
      expect(box!.width).toBeLessThanOrEqual(320);
      await page.screenshot({ path: info.outputPath('candidate-upload-modal-320.png') });
      await page.keyboard.press('Escape');
      await expect(upload).toHaveCount(0);
    }
    if (role === 'ADMIN') {
      await page.setViewportSize({ width: 320, height: 620 });
      await visit(page, '/admin');
      await page.getByRole('button', { name: 'Menu Quản trị' }).click();
      const users = page.getByRole('link', { name: /Người dùng|Users/i }).filter({ visible: true }).first();
      await expect(users).toBeVisible();
      await page.screenshot({ path: info.outputPath('admin-navigation-320.png') });
      await users.click();
      await expect(page).toHaveURL(/\/admin\/users$/);
    }
  });
}

test('trang công khai trên màn hình hẹp và rộng', async ({ page }, info) => {
  test.setTimeout(150_000);
  for (const route of ['/', '/jobs', ...(job ? ['/jobs/'+job] : []), '/employers', '/employers/login', '/employers/register', '/jobseekers/login', '/jobseekers/register', '/login', '/register', '/forgot-password', '/reset-password', '/help', '/oauth/complete']) {
    await page.setViewportSize({ width: 320, height: 760 });
    await visit(page, route);
    await viewportFits(page, route, 320);
    await page.screenshot({ path: info.outputPath((route.slice(1).replace(/[^a-zA-Z0-9-]/g, '-') || 'home') + '-320.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await viewportFits(page, route, 1440);
  }
  await page.setViewportSize({ width: 320, height: 380 });
  await page.getByRole('button', { name: /Góp ý và hỗ trợ|Feedback and support/i }).click();
  const support = page.getByRole('dialog');
  await support.getByRole('button', { name: /Góp ý sản phẩm|Product feedback/i }).click();
  await expect(support.getByRole('textbox')).toBeVisible();
  await support.getByRole('textbox').fill('Một nội dung góp ý dài. '.repeat(35));
  await support.getByRole('button', { name: /Sao chép góp ý|Copy feedback/i }).click({ trial: true });
  await page.screenshot({ path: info.outputPath('support-short-viewport.png') });
  await page.keyboard.press('Escape');
  await expect(support).toHaveCount(0);
});
