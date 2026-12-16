import { expect, test } from '@playwright/test';

for (const width of [1440, 768, 390]) {
  test(`Bộ lọc tìm việc giữ trạng thái và một viền focus ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      localStorage.setItem('midcv_lang', 'vi');
      localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    });

    await page.goto('/');
    const location = page.locator('input[list="midcv-home-locations"]');
    const keyword = page.getByRole('textbox', { name: 'Từ khóa việc làm' });
    const restore = page.getByRole('button', { name: 'Khôi phục', exact: true });
    const save = page.getByRole('button', { name: 'Lưu bộ lọc', exact: true });
    await expect(restore).toBeHidden();
    await expect(save).toBeDisabled();

    await location.fill('Hà Nội');
    await expect(location).toBeFocused();
    await expect(location).toHaveCSS('outline-style', 'none');
    await expect(location).toHaveCSS('box-shadow', 'none');
    await expect(location.locator('..')).toHaveCSS('outline-width', '2px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await keyword.fill('Backend');
    await save.click();
    await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
    await expect(keyword).toHaveValue('');
    await expect(location).toHaveValue('');
    await restore.click();
    await expect(keyword).toHaveValue('Backend');
    await expect(location).toHaveValue('Hà Nội');

    const announcement = page.getByRole('status').filter({ hasText: 'Đã khôi phục bộ lọc.' });
    await expect(announcement).toBeVisible();
    await expect(announcement).toBeHidden({ timeout: 6500 });
    await page.getByRole('button', { name: 'Tìm việc làm', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === '/jobs'
      && url.searchParams.get('keyword') === 'Backend'
      && url.searchParams.get('location') === 'Hà Nội');
  });
}
