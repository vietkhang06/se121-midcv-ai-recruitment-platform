import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const api = process.env.MIDCV_UI_ACCEPTANCE_API;
const password = process.env.MIDCV_UI_ACCEPTANCE_PASSWORD;

test.skip(!api || !password, 'Cần Backend kiểm thử riêng và mật khẩu cho tài khoản mẫu');

async function configure(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('midcv_lang', 'vi');
    localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
  });
}

async function signIn(page: Page, request: APIRequestContext, email: string, role: 'RECRUITER' | 'CANDIDATE') {
  const response = await request.post(`${api}/api/v1/auth/login`, { data: { email, password } });
  expect(response.ok()).toBeTruthy();
  const { data } = await response.json();
  expect(data.userId).toBeTruthy();
  expect(data.role === 'HR' ? 'RECRUITER' : data.role).toBe(role);
  await page.addInitScript(({ user, token }) => {
    localStorage.setItem('auth_user', JSON.stringify(user));
    localStorage.setItem('auth_token', token);
  }, {
    user: { id: data.userId, role, email, fullName: role === 'CANDIDATE' ? 'Ứng viên kiểm thử' : 'Nhà tuyển dụng kiểm thử' },
    token: data.accessToken,
  });
  return data.accessToken as string;
}

test('Khách tìm việc qua Backend và mở menu ở ba kích thước', async ({ page }, info) => {
  test.setTimeout(60_000);
  await configure(page);
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();
    await page.screenshot({ path: info.outputPath(`trang-chu-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width < 1024) await page.locator('#mobile-menu-btn').click();
    const trigger = page.locator('summary:visible').filter({ hasText: /^Việc làm$/ }).first();
    await trigger.focus();
    await trigger.press('Enter');
    await expect(page.getByRole('link', { name: 'Tất cả việc làm' })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`menu-viec-lam-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Tất cả việc làm' })).toBeHidden();
    if (width < 1024 && (await trigger.isVisible())) await page.locator('#mobile-menu-btn').click();
  }
  await page.getByRole('button', { name: 'Hà Nội', exact: true }).click();
  await page.getByRole('combobox', { name: 'Lọc theo ngành' }).selectOption('Technology');
  const viewAll = page.getByRole('link', { name: 'Xem tất cả', exact: true });
  const filteredUrl = await viewAll.getAttribute('href');
  expect(new URL(filteredUrl!, 'http://localhost').searchParams.get('location')).toBe('Hà Nội');
  expect(new URL(filteredUrl!, 'http://localhost').searchParams.get('industry')).toBe('Technology');
  await page.getByRole('textbox', { name: 'Từ khóa việc làm' }).fill('Backend');
  await page.getByRole('button', { name: 'Tìm việc làm', exact: true }).click();
  await expect(page).toHaveURL(/\/jobs\?keyword=Backend/);
  await expect(page.locator('article').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('danh-sach-390.png'), fullPage: true });
  await page.locator('article').first().getByRole('heading').getByRole('link').click();
  await expect(page).toHaveURL(/\/jobs\/[a-f0-9-]+/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.screenshot({ path: info.outputPath('chi-tiet-390.png'), fullPage: true });
});

test('Nhà tuyển dụng lưu lương và đọc lại từ Backend', async ({ page, request }, info) => {
  await configure(page);
  test.setTimeout(90_000);
  const email = process.env.MIDCV_UI_ACCEPTANCE_HR || 'hr.fptsoftware@example.test';
  const token = await signIn(page, request, email, 'RECRUITER');
  const headers = { Authorization: `Bearer ${token}` };
  await page.goto('/candidate');
  await expect(page.getByRole('link', { name: 'Trang ứng viên', exact: true })).toBeHidden();
  await page.goto('/recruiter/jobs/new');
  await page.getByLabel('Tiêu đề vị trí tuyển dụng').fill('Kỹ sư phần mềm kiểm thử đãi ngộ');
  await page.getByRole('textbox', { name: 'Mô tả công việc' }).fill('Xây dựng và kiểm thử tính năng cho dự án mẫu.');
  await page.getByLabel('Cách công bố').selectOption('RANGE');
  await page.getByLabel('Mức tối thiểu', { exact: true }).fill('15');
  await page.getByLabel('Mức tối đa', { exact: true }).fill('24');
  await page.getByLabel('Tiền tệ').selectOption('USD');
  await page.getByLabel('Kỳ trả lương').selectOption('HOUR');
  await page.getByLabel('Cách tính lương').selectOption('NET');
  await page.getByLabel('Thưởng', { exact: true }).fill('Thưởng kết quả');
  await page.screenshot({ path: info.outputPath('soan-jd.png'), fullPage: true });
  const persisted = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/jobs/draft') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  const response = await persisted;
  expect(response.status()).toBe(201);
  const { data: created } = await response.json();
  const read = await request.get(`${api}/api/v1/recruiter/jobs/${created.id}`, { headers });
  expect(read.ok()).toBeTruthy();
  expect((await read.json()).data).toMatchObject({
    minSalary: 15, maxSalary: 24, salaryMode: 'RANGE', salaryCurrency: 'USD',
    salaryPeriod: 'HOUR', salaryBasis: 'NET', bonusDescription: 'Thưởng kết quả',
  });
  await page.goto(`/recruiter/jobs/${created.id}/edit`);
  await expect(page.getByLabel('Cách công bố')).toHaveValue('RANGE');
  await expect(page.getByLabel('Kỳ trả lương')).toHaveValue('HOUR');

  for (const mode of ['UNDISCLOSED', 'NEGOTIABLE', 'FIXED', 'FROM', 'UP_TO', 'STIPEND']) {
    await page.getByLabel('Cách công bố').selectOption(mode);
    if (mode === 'FIXED' || mode === 'STIPEND') await page.getByLabel('Số tiền').fill('0');
    if (mode === 'FROM') await page.getByLabel('Mức tối thiểu', { exact: true }).fill('15');
    if (mode === 'UP_TO') await page.getByLabel('Mức tối đa', { exact: true }).fill('24');
    const updated = page.waitForResponse((result) =>
      result.url().endsWith(`/api/v1/jobs/${created.id}`) && result.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    expect((await updated).status()).toBe(200);
    await expect(page).toHaveURL(/\/recruiter\/jobs$/);
    await page.goto(`/recruiter/jobs/${created.id}/edit`);
    await expect(page.getByLabel('Cách công bố')).toHaveValue(mode);
  }

});

test('Ứng viên vào dashboard từ menu và thấy hạn mức thật', async ({ page, request }, info) => {
  test.setTimeout(60_000);
  const email = process.env.MIDCV_UI_ACCEPTANCE_CANDIDATE;
  test.skip(!email, 'Cần tài khoản ứng viên kiểm thử đã xác minh');
  await configure(page);
  const token = await signIn(page, request, email!, 'CANDIDATE');
  const response = await request.get(`${api}/api/v1/candidate/cvs/quota`, { headers: { Authorization: `Bearer ${token}` } });
  expect(response.ok()).toBeTruthy();
  const { data: quota } = await response.json();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/');
    if (width < 1024) await page.locator('#mobile-menu-btn').click();
    await page.getByRole('link', { name: 'Trang ứng viên', exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/candidate$/);
    await expect(page.getByText(`${quota.currentCount}/${quota.maxLimit}`, { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`ung-vien-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/candidate/cvs');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('#cv-quota-badge')).toContainText(`${quota.currentCount}/${quota.maxLimit}`);
    if (!quota.canUpload) await expect(page.locator('#upload-cv-btn')).toBeDisabled();
    await page.screenshot({ path: info.outputPath(`thu-vien-cv-${width}.png`), fullPage: true });
    if (!quota.canUpload) {
      await page.goto('/candidate/cvs/builder');
      await expect(page.getByRole('link', { name: 'Về thư viện CV' })).toBeVisible();
    }

  }
  await page.goto('/jobs');
  const firstJob = page.locator('article').first();
  const save = firstJob.getByRole('button', { name: /^(Lưu việc làm|Bỏ lưu việc làm)$/ });
  await expect(save).toBeEnabled();
  const originalSaved = await save.getAttribute('aria-pressed');
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', originalSaved === 'true' ? 'false' : 'true');
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', originalSaved ?? 'false');
  await page.goto('/admin');
  await expect(page.locator('#role-guard-forbidden')).toBeVisible();

});
