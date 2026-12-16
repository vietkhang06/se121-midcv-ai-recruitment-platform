import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-HR-02 101 real applications load both API pages and remain searchable in HR FE', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_HR_B_EMAIL || !env.MIDCV_E2E_HR_B_PASSWORD || !env.MIDCV_E2E_HR_A_EMAIL ||
    !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_PAGINATION_JOB_ID, 'Supply isolated 101-application QA job and two HR tenants.');
  test.setTimeout(90_000);
  async function login(email: string, password: string) {
    const response = await request.post(`${api}/auth/login`, { data: { email, password } });
    expect(response.status()).toBe(200);
    return (await response.json()).data.accessToken as string;
  }
  const owner = await login(env.MIDCV_E2E_HR_B_EMAIL!, env.MIDCV_E2E_HR_B_PASSWORD!);
  const foreign = await login(env.MIDCV_E2E_HR_A_EMAIL!, env.MIDCV_E2E_HR_A_PASSWORD!);
  const jobId = env.MIDCV_E2E_PAGINATION_JOB_ID!;
  const path = `${api}/recruiter/jobs/${jobId}/applications`;
  const headers = { Authorization: `Bearer ${owner}` };
  const first = await request.get(`${path}?page=0&size=100`, { headers });
  const second = await request.get(`${path}?page=1&size=100`, { headers });
  expect(first.status()).toBe(200);
  expect(second.status()).toBe(200);
  const one = (await first.json()).data;
  const two = (await second.json()).data;
  expect(one.totalElements).toBe(101);
  expect(one.totalPages).toBe(2);
  expect(one.content).toHaveLength(100);
  expect(two.content).toHaveLength(1);
  const ids = [...one.content, ...two.content].map((row: { id: string }) => row.id);
  expect(new Set(ids).size).toBe(101);
  expect([403, 404]).toContain((await request.get(path, { headers: { Authorization: `Bearer ${foreign}` } })).status());

  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(env.MIDCV_E2E_HR_B_EMAIL!);
  await modal.locator('#auth-login-password').fill(env.MIDCV_E2E_HR_B_PASSWORD!);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
  await page.goto(`/recruiter/jobs/${jobId}/applications`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('body')).toContainText('101', { timeout: 30_000 });
  await page.getByRole('button', { name: /Mới nộp/ }).click();
  await expect(page.locator('main').last().getByRole('link', { name: /Chi tiết & Quyết định/ })).toHaveCount(101);
  await page.getByRole('button', { name: /Phù hợp hồ sơ/ }).click();
  await expect(page.getByText('Không tìm thấy hồ sơ nào')).toBeVisible();
  await page.getByRole('button', { name: /Tất cả/ }).first().click();
  const target = 'GK Page Candidate 100';
  await page.getByPlaceholder('Tìm tên ứng viên, CV...').fill(target);
  await expect(page.getByText(target, { exact: true })).toBeVisible();
  await expect(page.getByText('GK Page Candidate 000', { exact: true })).toHaveCount(0);
  await page.goto('/recruiter/pipeline');
  await page.locator('#pipeline-job-filter').selectOption(jobId);
  await expect(page.getByRole('region', { name: 'Bảng quy trình tuyển dụng' }).locator('article.kanban-card')).toHaveCount(101, { timeout: 30_000 });
  await page.goto('/recruiter');
  await expect(page.locator('body')).toContainText('101', { timeout: 30_000 });
});
