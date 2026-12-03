import { expect, test } from '@playwright/test';

// UI contracts use isolated API fixtures; no application or package is purchased.
for (const { available, view } of [{ available: false, view: false }, { available: true, view: false }, { available: true, view: true }, { available: undefined, view: false }]) {
  test(`Quick Apply employer AI eligibility ${available}; candidate optionally views fit ${view}`, async ({ page }) => {
    const job = { id: 'ai-gate-job', title: 'AI gate fixture', companyName: 'Fixture',
      status: 'PUBLISHED', industry: 'Technology', aiScreeningAvailable: available };
    const cv = { id: 'confirmed', title: 'Confirmed CV', status: 'CONFIRMED', isDefault: true };
    let previews = 0;
    let submission: Record<string, unknown> | undefined;
    await page.addInitScript(() => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
      localStorage.setItem('auth_user', JSON.stringify({ id: 'candidate', role: 'CANDIDATE', emailVerified: true }));
      localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
      localStorage.setItem('midcv_lang', 'vi');
    });
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const send = (data: unknown) => route.fulfill({ json: { success: true, data } });
      if (path.endsWith('/match-preview')) {
        previews++;
        return send({ overallScore: null, status: 'INSUFFICIENT_DATA' });
      }
      if (path.endsWith('/candidate/applications') && route.request().method() === 'POST') {
        submission = route.request().postDataJSON();
        return send({ id: 'submitted', job, jobId: job.id, appliedCvId: cv.id,
          status: 'SUBMITTED', aiAnalysisConsent: submission?.aiAnalysisConsent });
      }
      if (path.endsWith('/candidate/cvs')) return send([cv]);
      if (path.endsWith(`/jobs/${job.id}`)) return send(job);
      if (path.endsWith('/jobs')) return send({ content: [job], totalPages: 1 });
      return send([]);
    });
    await page.goto(`/jobs/${job.id}?apply=1`);
    const dialog = page.getByRole('dialog', { name: 'Ứng tuyển' });
    await expect(dialog.getByRole('combobox')).toHaveValue(cv.id);
    const consent = dialog.getByRole('checkbox');
    await expect(consent).toHaveCount(0);
    if (available === true) {
      const preview = dialog.getByRole('button', { name: 'Xem độ phù hợp với JD' });
      await expect(preview).toBeVisible();
      if (view) {
        await preview.click();
        await expect.poll(() => previews).toBe(1);
        await expect(preview).toBeEnabled();
      }
    } else {
      await expect(consent).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'Xem độ phù hợp với JD' })).toHaveCount(0);
    }
    await dialog.getByRole('button', { name: /Nộp đơn ứng tuyển/i }).click();
    await expect.poll(() => Boolean(submission)).toBe(true);
    expect(submission?.aiAnalysisConsent).not.toBe(true);
    expect(previews).toBe(view ? 1 : 0);
    if (available !== true) {
      await expect(dialog.getByText('Đã lưu đơn và CV đã chọn. Nhà tuyển dụng sẽ xem xét hồ sơ.')).toBeVisible();
    }
  });
}
