import { expect, test, type Page } from '@playwright/test';

const candidate = () => {
  localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
  localStorage.setItem('midcv_lang', 'vi');
  localStorage.setItem('auth_user', JSON.stringify({
    id: 'qa-candidate-lifecycle', email: 'candidate@synthetic.example',
    fullName: 'Ứng viên QA', role: 'CANDIDATE', emailVerified: true,
  }));
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  localStorage.setItem('auth_token', `eyJhbGciOiJub25lIn0.${payload}.synthetic`);
};

async function mockCandidateReadApis(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = { content: [], totalPages: 0, totalElements: 0 };
    if (path.endsWith('/candidate/profile')) data = { id: 'qa-candidate-lifecycle', fullName: 'Ứng viên QA', targetIndustry: 'Technology' };
    else if (path.endsWith('/candidate/cvs/quota')) data = { plan: 'STANDARD', currentCount: 0, maxLimit: 2, remainingSlots: 2, canUpload: true };
    else if (path.endsWith('/candidate/cvs') || path.endsWith('/candidate/applications')) data = [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });
}

test.describe('Lớp trình bày giao diện tuyển dụng (API được giả lập, không phải live API acceptance)', () => {
  test('thứ tự thanh điều hướng ứng viên đúng trên desktop và mobile', async ({ page }, info) => {
    await page.addInitScript(candidate);
    await mockCandidateReadApis(page);

    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto('/jobs');
    const desktop = page.locator('nav.hidden.lg\\:flex').first();
    await expect(desktop.locator('a[href="/candidate"]')).toBeVisible();
    const desktopOrder = await desktop.evaluate((nav) => {
      const dashboard = nav.querySelector('a[href="/candidate"]')!;
      const summaries = [...nav.querySelectorAll('details > summary')];
      const tools = [...nav.querySelectorAll('a')].find((link) => link.textContent?.trim() === 'Công cụ')!;
      return [dashboard, summaries[0], summaries[1], tools].map((el) => el.getBoundingClientRect().left);
    });
    expect(desktopOrder[0]).toBeLessThan(desktopOrder[1]);
    expect(desktopOrder[1]).toBeLessThan(desktopOrder[2]);
    expect(desktopOrder[2]).toBeLessThan(desktopOrder[3]);
    await page.screenshot({ path: info.outputPath('candidate-navbar-desktop.png'), fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.locator('#mobile-menu-btn').click();
    const drawer = page.locator('nav.flex-col').first();
    await expect(drawer.locator('a[href="/candidate"]')).toBeVisible();
    const mobileOrder = await drawer.evaluate((nav) => {
      const dashboard = nav.querySelector('a[href="/candidate"]')!;
      const jobs = [...nav.querySelectorAll('details > summary')][0];
      const cv = nav.querySelector('a[href="/candidate/cvs"]')!;
      const tools = nav.querySelector('a[href="/candidate/applications"]')!;
      return [dashboard, jobs, cv, tools].map((el) => el.getBoundingClientRect().top);
    });
    expect(mobileOrder[0]).toBeLessThan(mobileOrder[1]);
    expect(mobileOrder[1]).toBeLessThan(mobileOrder[2]);
    expect(mobileOrder[2]).toBeLessThan(mobileOrder[3]);
    await page.screenshot({ path: info.outputPath('candidate-navbar-mobile.png'), fullPage: false });
  });

  test('cụm bốn thẻ thống kê không có đường viền ngang chung, từng thẻ còn viền bo góc', async ({ page }, info) => {
    await page.addInitScript(candidate);
    await mockCandidateReadApis(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/candidate');

    const overview = page.locator('.candidate-dashboard-overview');
    await expect(overview.locator(':scope > div')).toHaveCount(4);
    const style = await overview.evaluate((section) => {
      const wrapper = section.parentElement!;
      const cards = [...section.children].map((card) => {
        const css = getComputedStyle(card);
        return { bottom: css.borderBottomWidth, radius: css.borderRadius, classes: (card as HTMLElement).className };
      });
      const css = getComputedStyle(section);
      const parentCss = getComputedStyle(wrapper);
      return {
        sectionBottom: css.borderBottomWidth,
        parentBottom: parentCss.borderBottomWidth,
        afterContent: getComputedStyle(wrapper, '::after').content,
        afterBackground: getComputedStyle(wrapper, '::after').backgroundColor,
        cards,
      };
    });
    expect(style.sectionBottom).toBe('0px');
    expect(style.parentBottom).toBe('0px');
    expect(style.afterContent).toBe('none');
    for (const card of style.cards) {
      expect(card.bottom).toBe('1px');
      expect(card.radius).not.toBe('0px');
      expect(card.classes).toContain('hover:shadow-lg');
    }
    await overview.screenshot({ path: info.outputPath('candidate-dashboard-statistics.png') });
  });
});
