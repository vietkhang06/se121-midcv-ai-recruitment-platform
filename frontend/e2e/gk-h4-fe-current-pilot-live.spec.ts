import { expect, test } from '@playwright/test';

test('GK-MATCH-04 current live pilot FE ranking follows current Backend order', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_HR_A_EMAIL || !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_HR_A_JOB_ID,
    'Supply isolated QA HR and AI-eligible job.');
  const api = 'http://localhost:8080/api/v1';
  const auth = await request.post(`${api}/auth/login`, { data: { email: env.MIDCV_E2E_HR_A_EMAIL, password: env.MIDCV_E2E_HR_A_PASSWORD } });
  expect(auth.status()).toBe(200);
  const token = (await auth.json()).data.accessToken as string;
  const id = env.MIDCV_E2E_HR_A_JOB_ID!;
  const response = await request.get(`${api}/matching/jobs/${id}/rankings?page=0&size=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  const items = (await response.json()).data.content as Array<{
    applicationId: string; rank: number; calculationStatus: string; overallScore: number | null;
  }>;
  const ready = items.filter(item => item.calculationStatus === 'PGVECTOR_READY');
  expect(ready.length).toBeGreaterThan(0);

  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(env.MIDCV_E2E_HR_A_EMAIL!);
  await modal.locator('#auth-login-password').fill(env.MIDCV_E2E_HR_A_PASSWORD!);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
  await page.goto(`/recruiter/jobs/${id}/ranking`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bảng Xếp Hạng', { timeout: 30_000 });
  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(ready.length, { timeout: 30_000 });
  for (let index = 0; index < ready.length; index++) {
    await expect(rows.nth(index).locator(`a[href*="/recruiter/applications/${ready[index].applicationId}"]`).first()).toBeVisible();
    await expect(rows.nth(index)).toContainText(`#${ready[index].rank}`);
    expect(ready[index].overallScore).not.toBeNull();
    const formatted = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      .format(ready[index].overallScore!);
    await expect(rows.nth(index)).toContainText(`${formatted}%`);
  }
});
