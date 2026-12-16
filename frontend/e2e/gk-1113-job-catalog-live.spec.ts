import { expect, test } from '@playwright/test';

test('GK-JOB-01 public catalog search uses live backend results', async ({ page, request }) => {
  const response = await request.get('http://127.0.0.1:8080/api/v1/jobs?page=0&size=20');
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  const rows = payload?.data?.content ?? payload?.content ?? [];
  const jobs = rows.filter((job: { title?: string; status?: string }) => job.status === 'PUBLISHED' && job.title);
  expect(jobs.length).toBeGreaterThan(1);
  const first = jobs[0].title as string;
  const second = jobs.find((job: { title: string }) => job.title !== first)?.title as string;
  expect(second).toBeTruthy();

  await page.addInitScript(() => {
    localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    localStorage.setItem('midcv_lang', 'en');
  });
  await page.goto('/jobs');
  await expect(page.getByText(first, { exact: true }).first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Search keyword' }).fill(first);
  await expect(page.getByText(first, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(second, { exact: true })).toHaveCount(0);
});

for (const width of [390, 768, 1440]) {
  test(`GK-UI-01 public catalog and job detail stay readable at ${width}px (live)`, async ({ page, request }, info) => {
    const response = await request.get('http://127.0.0.1:8080/api/v1/jobs?page=0&size=20');
    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    const job = (payload?.data?.content ?? []).find((row: { id?: string; status?: string }) => row.id && row.status === 'PUBLISHED');
    expect(job?.id).toBeTruthy();
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [label, path] of [['catalog', '/jobs'], ['detail', `/jobs/${job.id}`]] as const) {
      await page.goto(path);
      await expect(page.locator('main').first()).toBeVisible();
      await expect(page.getByText(job.title, { exact: true }).first()).toBeVisible();
      const size = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(size.scroll, `${label} at ${width}px overflows`).toBeLessThanOrEqual(size.client + 2);
      await page.screenshot({ path: info.outputPath(`${label}-${width}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}
