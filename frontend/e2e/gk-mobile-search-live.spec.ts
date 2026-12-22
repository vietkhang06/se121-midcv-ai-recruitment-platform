import { test, expect } from '@playwright/test';

test('Mobile home search moves focus to results once and keeps focus while editing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('hasSeenFirstVisitOnboarding', 'true'));
  await page.goto('/');
  await page.getByRole('textbox', {name:'Từ khóa việc làm'}).fill('Frontend');
  await page.getByRole('button', {name:'Tìm việc làm', exact:true}).click();
  const results = page.getByRole('region', { name:'Kết quả tìm việc' });
  await expect(results).toBeFocused();
  await expect(results).toBeInViewport();
  await expect(results.getByRole('status')).toContainText('Hiển thị');
  await page.screenshot({ path:test.info().outputPath('mobile-results.png') });
  const keyword = page.getByRole('textbox', {name:'Từ khóa tìm kiếm'});
  await keyword.fill('no-such-midcv-job-839213');
  await expect(results.getByRole('status')).toContainText('Hiển thị 0');
  await expect(keyword).toBeFocused();
});
