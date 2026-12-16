import { expect, test } from '@playwright/test';

test('GK-E2E-03 real OCR CV opens in Candidate review UI', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_CANDIDATE_EMAIL || !env.MIDCV_E2E_CANDIDATE_PASSWORD,
    'Supply isolated OCR QA Candidate account.');
  const api = 'http://localhost:8080/api/v1';
  const auth = await request.post(`${api}/auth/login`, { data: { email: env.MIDCV_E2E_CANDIDATE_EMAIL, password: env.MIDCV_E2E_CANDIDATE_PASSWORD } });
  expect(auth.status()).toBe(200);
  const token = (await auth.json()).data.accessToken as string;
  const cvs = await request.get(`${api}/candidate/cvs?page=0&size=100`, { headers: { Authorization: `Bearer ${token}` } });
  expect(cvs.status()).toBe(200);
  const item = (await cvs.json()).data.content.find((cv: { title?: string }) => cv.title?.startsWith('Vietnamese OCR acceptance'));
  expect(item?.id).toBeTruthy();
  const review = await request.get(`${api}/candidate/cvs/${item.id}/review`, { headers: { Authorization: `Bearer ${token}` } });
  expect(review.status()).toBe(200);
  expect((await review.json()).data.rawText?.length).toBeGreaterThan(30);

  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(env.MIDCV_E2E_CANDIDATE_EMAIL!);
  await modal.locator('#auth-login-password').fill(env.MIDCV_E2E_CANDIDATE_PASSWORD!);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
  await page.goto(`/candidate/cvs/builder?edit=${item.id}`);
  await expect(page.getByRole('textbox', { name: 'Tiêu đề hồ sơ' })).toHaveValue(/Vietnamese OCR acceptance/, { timeout: 30_000 });
  await expect(page.locator('body')).not.toContainText('Application error');
  await page.screenshot({ path: test.info().outputPath('ocr-review-live.png'), fullPage: true });
});
