import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-E2E-04 invalid upload, duplicate apply, expired bearer, browser CV request recovery', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_CANDIDATE_EMAIL || !env.MIDCV_E2E_CANDIDATE_PASSWORD ||
    !env.MIDCV_E2E_CV_ID || !env.MIDCV_E2E_HR_A_JOB_ID, 'Supply isolated Candidate QA account and CV/JD IDs.');
  test.setTimeout(90_000);
  const login = await request.post(`${api}/auth/login`, { data: { email: env.MIDCV_E2E_CANDIDATE_EMAIL, password: env.MIDCV_E2E_CANDIDATE_PASSWORD } });
  expect(login.status()).toBe(200);
  const access = (await login.json()).data.accessToken as string;
  const headers = { Authorization: `Bearer ${access}` };
  const upload = await request.post(`${api}/candidate/cvs/upload`, {
    headers,
    multipart: { file: { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('not a CV') }, title: 'GK invalid upload QA' },
  });
  expect([400, 415, 422]).toContain(upload.status());
  const duplicate = await request.post(`${api}/candidate/applications`, {
    headers, data: { jobId: env.MIDCV_E2E_HR_A_JOB_ID, cvId: env.MIDCV_E2E_CV_ID },
  });
  expect([400, 409, 422]).toContain(duplicate.status());
  expect((await request.get(`${api}/candidate/cvs`, { headers: { Authorization: 'Bearer expired.invalid.token' } })).status()).toBe(401);

  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(env.MIDCV_E2E_CANDIDATE_EMAIL!);
  await modal.locator('#auth-login-password').fill(env.MIDCV_E2E_CANDIDATE_PASSWORD!);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
  const cvList = (url: URL) => url.pathname === '/api/v1/candidate/cvs';
  await page.route(cvList, route => route.abort('failed'));
  await page.goto('/candidate/cvs');
  await expect(page.getByText('Không thể tải thư viện CV')).toBeVisible({ timeout: 20_000 });
  await page.unroute(cvList);
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Không thể tải thư viện CV')).toHaveCount(0);
  await expect(page.locator('body')).toContainText('Thư Viện CV Của Tôi');
});
