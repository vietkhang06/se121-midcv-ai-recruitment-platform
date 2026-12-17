import { expect, test, type Page } from '@playwright/test';

const backend = 'http://localhost:8080';
const mailpit = 'http://localhost:8025';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  const dialog = page.getByTestId('auth-modal');
  await expect(dialog).toBeVisible();
  await dialog.locator('#auth-login-email').fill(email);
  await dialog.locator('#auth-login-password').fill(password);
  await dialog.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(dialog).toHaveCount(0);
}

test('GK-AUTH-01/HR-01 fresh HR registers, awaits verification, then publishes in FE (live)', async ({ page, request, browser }, info) => {
  test.setTimeout(180000);
  const adminEmail = process.env.MIDCV_E2E_ADMIN_EMAIL;
  const adminPassword = process.env.MIDCV_E2E_ADMIN_PASSWORD;
  expect(adminEmail && adminPassword, 'Supply private QA admin credentials via environment').toBeTruthy();
  const stamp = Date.now();
  const email = `gk.hr.live.${stamp}@example.test`;
  const password = `GkLive${stamp}!`;
  const companyName = `GK Live Company ${stamp}`;
  const jobTitle = `GK Live QA Job ${stamp}`;
  const fillJob = async () => {
    await page.getByRole('textbox', { name: 'Tiêu đề vị trí tuyển dụng' }).fill(jobTitle);
    await page.getByLabel('Số lượng tuyển').fill('1');
    await page.getByLabel('Hạn nộp hồ sơ').fill('2099-12-31');
    await page.getByRole('textbox', { name: 'Mô tả công việc' }).fill('Vị trí kiểm thử hành trình nhà tuyển dụng.');
  };

  await page.goto('/register?role=hr');
  await page.locator('#register-full-name-input').fill('GK Live HR');
  await page.locator('#register-company-name-input').fill(companyName);
  await page.locator('#register-email-input').fill(email);
  await page.locator('#register-password-input').fill(password);
  await page.locator('#register-confirm-password-input').fill(password);
  await page.locator('form input[type="checkbox"]').check();
  await page.locator('#register-submit-btn').click();
  await expect(page.getByRole('status')).toBeVisible({ timeout: 30000 });

  let token: string | undefined;
  for (let attempt = 0; attempt < 30 && !token; attempt++) {
    const inbox = await request.get(`${mailpit}/api/v1/messages?limit=200`);
    expect(inbox.ok()).toBeTruthy();
    const summary = await inbox.json();
    const message = summary.messages?.find((item: { To?: Array<{ Address?: string }> }) =>
      item.To?.some(recipient => recipient.Address?.toLowerCase() === email));
    if (message?.ID) {
      const detail = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
      expect(detail.ok()).toBeTruthy();
      const body = await detail.json();
      token = body.Text?.match(/verify-email\?token=([^\s&"'<>]+)/)?.[1];
    }
    if (!token) await new Promise(resolve => setTimeout(resolve, 500));
  }
  expect(token, 'Fresh HR email must be delivered').toBeTruthy();
  const verified = await request.post(`${backend}/api/v1/auth/verify-email`, { data: { token } });
  expect(verified.status()).toBe(200);

  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/recruiter(?:\/|$)/);
  const hrToken = await page.evaluate(() => localStorage.getItem('auth_token'));
  expect(hrToken).toBeTruthy();
  const companyBefore = await request.get(`${backend}/api/v1/recruiter/company`, { headers: { Authorization: `Bearer ${hrToken}` } });
  expect(companyBefore.status()).toBe(200);
  expect((await companyBefore.json()).data.verificationStatus).toBe('PENDING');
  await page.goto('/recruiter/company');
  await expect(page.getByText(companyName, { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('hr-company-pending.png'), fullPage: true });
  await page.goto('/recruiter/jobs/new');
  await fillJob();
  await expect(page.getByRole('button', { name: 'Chờ xác minh' })).toBeDisabled();
  await expect(page.getByText(/Doanh nghiệp của bạn đang chờ xác minh/)).toBeVisible();

  const admin = await browser.newContext();
  try {
    const adminPage = await admin.newPage();
    await signIn(adminPage, adminEmail!, adminPassword!);
    await expect(adminPage).toHaveURL(/\/admin(?:\/|$)/);
    await adminPage.goto('/admin/companies');
    await adminPage.locator('input[placeholder*="Tìm theo tên"]').fill(companyName);
    const row = adminPage.getByRole('row').filter({ hasText: companyName });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Xác minh', exact: true }).click();
    await adminPage.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(adminPage.getByText(companyName, { exact: true }).first()).toBeVisible();
    await adminPage.screenshot({ path: info.outputPath('admin-company-verified.png'), fullPage: true });
  } finally {
    await admin.close();
  }

  const companyAfter = await request.get(`${backend}/api/v1/recruiter/company`, { headers: { Authorization: `Bearer ${hrToken}` } });
  expect(companyAfter.status()).toBe(200);
  expect((await companyAfter.json()).data.verificationStatus).toBe('VERIFIED');
  await page.goto('/recruiter/company');
  await page.screenshot({ path: info.outputPath('hr-company-verified.png'), fullPage: true });
  await page.goto('/recruiter/jobs/new');
  await fillJob();
  await page.getByLabel('Cách công bố').selectOption('FIXED');
  await page.getByLabel('Số tiền').fill('-1');
  await page.getByRole('button', { name: 'Đăng tin', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Nhập một mức lương hợp lệ' })).toBeVisible();
  await page.getByLabel('Cách công bố').selectOption('NEGOTIABLE');
  await page.getByLabel('Số lượng tuyển').fill('0');
  await page.getByRole('button', { name: 'Đăng tin', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Số lượng tuyển phải là số nguyên' })).toBeVisible();
  await page.getByLabel('Số lượng tuyển').fill('1');
  await page.getByRole('button', { name: 'Đăng tin', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByText(/Đã xuất bản tin tuyển dụng thành công/)).toBeVisible({ timeout: 30000 });
  const published = await request.get(`${backend}/api/v1/jobs?query=${encodeURIComponent(jobTitle)}&page=0&size=20`);
  expect(published.status()).toBe(200);
  const rows = (await published.json()).data.content;
  const job = rows.find((item: { title?: string }) => item.title === jobTitle);
  expect(job?.status).toBe('PUBLISHED');
  expect(job?.salaryNegotiable).toBe(true);
  expect(job?.minSalary).toBeNull();
  expect(job?.maxSalary).toBeNull();
  const guest = await browser.newContext();
  try {
    const detail = await guest.newPage();
    await detail.goto(`/jobs/${job.id}`);
    await expect(detail.getByRole('heading', { name: jobTitle })).toBeVisible();
    await detail.screenshot({ path: info.outputPath('guest-published-job.png'), fullPage: true });
    await page.goto(`/recruiter/jobs/${job.id}`);
    await page.getByRole('button', { name: 'Đóng tin', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(page.getByText('Đã đóng', { exact: true })).toBeVisible();
    const closed = await request.get(`${backend}/api/v1/jobs/${job.id}`);
    expect(closed.status()).toBe(200);
    expect((await closed.json()).data.status).toBe('CLOSED');
    await detail.reload();
    await expect(detail.getByRole('button', { name: 'Ứng tuyển', exact: true })).toBeDisabled();
    await detail.screenshot({ path: info.outputPath('guest-closed-job.png'), fullPage: true });
  } finally {
    await guest.close();
  }
});
