import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const candidateEmail = process.env.MIDCV_E2E_CANDIDATE_EMAIL;
const candidatePassword = process.env.MIDCV_E2E_CANDIDATE_PASSWORD;
const hrEmail = process.env.MIDCV_E2E_HR_A_EMAIL;
const hrPassword = process.env.MIDCV_E2E_HR_A_PASSWORD;
const cvId = process.env.MIDCV_E2E_CV_ID;
const jobId = process.env.MIDCV_E2E_HR_A_JOB_ID;
const applicationId = process.env.MIDCV_E2E_HR_A_APPLICATION_ID;
const freshJobId = process.env.MIDCV_E2E_FRESH_JOB_ID;

async function signIn(page: Page, email: string, password: string, role: 'candidate' | 'recruiter') {
  await page.goto('/login');
  const dialog = page.getByTestId('auth-modal');
  await dialog.locator('#auth-login-email').fill(email);
  await dialog.locator('#auth-login-password').fill(password);
  const login = page.waitForResponse(response =>
    response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/auth/login'
  );
  await dialog.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  expect((await login).status(), 'Login API must accept the QA account').toBe(200);
  // The modal can stay mounted while Next.js loads the authenticated workspace.
  await page.waitForURL(url => url.pathname.split('/')[1] === role, { waitUntil: 'domcontentloaded' });
  await expect(dialog).toHaveCount(0);
}

async function capture(page: Page, path: string, output: string) {
  await page.goto(path);
  await expect(page.locator('body')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Application error');
  if (path.includes('/ranking')) {
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Candidate Ranking|Xếp Hạng Ứng Viên/, { timeout: 30_000 });
  }
  if (path.includes('/candidate/applications/')) {
    await expect(page.locator('body')).toContainText(applicationId!, { timeout: 30_000 });
  }
  await expect(page.getByText(/Đang tải|Loading/i)).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: output, fullPage: true, animations: 'disabled' });
}

for (const width of [390, 768, 1440]) {
  test(`GK-UI-01 live authenticated screen matrix ${width}px`, async ({ browser }, info) => {
    test.skip(!candidateEmail || !candidatePassword || !hrEmail || !hrPassword || !cvId || !jobId || !applicationId || !freshJobId,
      'Supply isolated candidate/HR QA credentials and real CV/JD/application IDs.');
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const hrContext = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const hrPage = await hrContext.newPage();
    const errors: string[] = [];
    const evidenceDir = process.env.MIDCV_E2E_SCREENSHOT_DIR;
    if (evidenceDir) await mkdir(evidenceDir, { recursive: true });
    const output = (name: string) => evidenceDir ? join(evidenceDir, name) : info.outputPath(name);
    page.on('pageerror', error => errors.push(error.message));
    hrPage.on('pageerror', error => errors.push(error.message));
    try {
      await signIn(page, candidateEmail!, candidatePassword!, 'candidate');
      await capture(page, '/candidate/cvs', output(`cv-library-${width}.png`));
      await capture(page, `/candidate/cvs/builder?edit=${cvId}`, output(`cv-editor-${width}.png`));
      await capture(page, `/candidate/applications/${applicationId}`, output(`candidate-inspection-${width}.png`));
      await page.goto(`/jobs/${freshJobId}`);
      const apply = page.getByRole('button', { name: 'Ứng tuyển', exact: true });
      await expect(apply).toBeEnabled();
      await apply.click();
      await expect(page.getByRole('dialog', { name: 'Ứng tuyển', exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
      await page.screenshot({ path: output(`quick-apply-${width}.png`), fullPage: true, animations: 'disabled' });
      await page.keyboard.press('Escape');
      await capture(page, `/jobs/${freshJobId}`, output(`job-detail-${width}.png`));

      await signIn(hrPage, hrEmail!, hrPassword!, 'recruiter');
      await capture(hrPage, '/recruiter', output(`hr-workspace-${width}.png`));
      await capture(hrPage, `/recruiter/jobs/${jobId}/ranking`, output(`hr-ranking-${width}.png`));
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await hrContext.close();
    }
  });
}
