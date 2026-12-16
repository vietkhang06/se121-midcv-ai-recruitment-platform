import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-MATCH-03 live AI inspection matches FE and does not invent disconnected GitHub evidence', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_HR_A_EMAIL || !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_HR_A_APPLICATION_ID,
    'Supply isolated AI-eligible HR QA application.');
  const auth = await request.post(`${api}/auth/login`, { data: { email: env.MIDCV_E2E_HR_A_EMAIL, password: env.MIDCV_E2E_HR_A_PASSWORD } });
  expect(auth.status()).toBe(200);
  const token = (await auth.json()).data.accessToken as string;
  const id = env.MIDCV_E2E_HR_A_APPLICATION_ID!;
  const response = await request.get(`${api}/matching/applications/${id}/inspection`, { headers: { Authorization: `Bearer ${token}` } });
  expect(response.status()).toBe(200);
  const data = (await response.json()).data;
  expect(data.calculationStatus).toBe('PGVECTOR_READY');
  expect(data.detailAccess).toBe(true);
  expect(data.matchFactors.map((factor: { factorName: string }) => factor.factorName)).toEqual(expect.arrayContaining([
    'SKILL_REQUIRED', 'SKILL_PREFERRED', 'EXPERIENCE', 'EDUCATION', 'PROJECT',
  ]));
  expect(data.githubAssessment.status).toBe('NOT_CONNECTED');
  expect(data.evidences).toHaveLength(0);

  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(env.MIDCV_E2E_HR_A_EMAIL!);
  await modal.locator('#auth-login-password').fill(env.MIDCV_E2E_HR_A_PASSWORD!);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
  await page.goto(`/recruiter/applications/${id}`);
  await expect(page.locator('body')).toContainText('Giải thích kết quả đối sánh', { timeout: 30_000 });
  await expect(page.locator('body')).toContainText('Chưa liên kết');
  await expect(page.locator('body')).toContainText('Kỹ năng bắt buộc');
  await page.screenshot({ path: test.info().outputPath('match-inspection-live.png'), fullPage: true });
});
