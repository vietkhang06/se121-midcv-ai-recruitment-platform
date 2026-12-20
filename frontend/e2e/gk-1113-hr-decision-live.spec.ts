import { expect, test, type Page } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';
const hrEmail = process.env.MIDCV_E2E_HR_A_EMAIL;
const hrPassword = process.env.MIDCV_E2E_HR_A_PASSWORD;
const candidateEmail = process.env.MIDCV_E2E_DECISION_EMAIL || process.env.MIDCV_E2E_CANDIDATE_EMAIL;
const candidatePassword = process.env.MIDCV_E2E_DECISION_PASSWORD || process.env.MIDCV_E2E_CANDIDATE_PASSWORD;
// Decision tests consume a SUBMITTED application. Keep ranking and snapshot fixtures independent.
const applicationId = process.env.MIDCV_E2E_DECISION_APPLICATION_ID || process.env.MIDCV_E2E_HR_A_APPLICATION_ID;

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  const dialog = page.getByTestId('auth-modal');
  await dialog.locator('#auth-login-email').fill(email);
  await dialog.locator('#auth-login-password').fill(password);
  await dialog.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(dialog).toHaveCount(0);
}

test('GK-HR-03 live shortlist, stale conflict, Candidate status', async ({ page, browser, request }, info) => {
  test.skip(!hrEmail || !hrPassword || !candidateEmail || !candidatePassword || !applicationId,
    'Supply isolated QA HR/Candidate credentials and a SUBMITTED application ID.');
  test.setTimeout(120_000);
  const secondSession = await request.post(`${api}/auth/login`, { data: { email: hrEmail, password: hrPassword } });
  expect(secondSession.status()).toBe(200);
  const staleToken = (await secondSession.json()).data.accessToken;
  await signIn(page, hrEmail!, hrPassword!);
  await page.goto(`/recruiter/applications/${applicationId}`);
  const shortlist = page.getByRole('button', { name: 'Đưa vào danh sách chọn' });
  await expect(shortlist).toBeVisible();
  await shortlist.click();
  const dialog = page.getByRole('dialog', { name: 'Đưa vào danh sách chọn' });
  await dialog.getByRole('textbox').fill('GK live decision QA');
  await dialog.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chuyển sang phỏng vấn' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('hr-shortlisted-live.png'), fullPage: true });

  const stale = await request.put(`${api}/recruiter/applications/${applicationId}/status`, {
    headers: { Authorization: `Bearer ${staleToken}` },
    data: { status: 'REJECTED', expectedStatus: 'SUBMITTED', decisionNote: 'Stale tab must not overwrite.' },
  });
  expect(stale.status()).toBe(409);
  const audit = await request.get(`${api}/recruiter/applications/${applicationId}/audit-logs?page=0&size=20`, {
    headers: { Authorization: `Bearer ${staleToken}` },
  });
  expect(audit.status()).toBe(200);
  const entries = (await audit.json()).data.content as Array<{ previousStatus: string; newStatus: string; decisionNote: string; createdAt: string; recruiterUserId: string }>;
  expect(entries.some(entry => entry.previousStatus === 'SUBMITTED' && entry.newStatus === 'SHORTLISTED'
    && entry.decisionNote === 'GK live decision QA' && Boolean(entry.createdAt) && Boolean(entry.recruiterUserId))).toBe(true);

  const candidateContext = await browser.newContext();
  try {
    const candidatePage = await candidateContext.newPage();
    await signIn(candidatePage, candidateEmail!, candidatePassword!);
    await candidatePage.goto(`/candidate/applications/${applicationId}`);
    await expect(candidatePage.getByText('Đã vào danh sách chọn', { exact: true })).toBeVisible();
    await candidatePage.screenshot({ path: info.outputPath('candidate-shortlisted-live.png'), fullPage: true });
    await page.getByRole('button', { name: 'Từ chối hồ sơ' }).click();
    const rejectDialog = page.getByRole('dialog', { name: 'Từ chối hồ sơ' });
    await rejectDialog.getByRole('textbox').fill('GK live reject QA');
    await rejectDialog.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(rejectDialog).toHaveCount(0);
    await candidatePage.reload();
    await expect(candidatePage.getByText('Đã từ chối', { exact: true })).toBeVisible();
    const finalAudit = await request.get(`${api}/recruiter/applications/${applicationId}/audit-logs?page=0&size=20`, {
      headers: { Authorization: `Bearer ${staleToken}` },
    });
    expect(finalAudit.status()).toBe(200);
    const finalEntries = (await finalAudit.json()).data.content as Array<{ previousStatus: string; newStatus: string; decisionNote: string; createdAt: string }>;
    expect(finalEntries.some(entry => entry.previousStatus === 'SHORTLISTED' && entry.newStatus === 'REJECTED'
      && entry.decisionNote === 'GK live reject QA' && Boolean(entry.createdAt))).toBe(true);
  } finally {
    await candidateContext.close();
  }
});
