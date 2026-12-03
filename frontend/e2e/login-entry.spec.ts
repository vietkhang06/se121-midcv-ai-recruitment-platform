import { test, expect } from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => { localStorage.setItem('midcv_lang','en'); });
  await page.route('**/api/v1/jobs*',route => route.fulfill({json:{success:true,data:{content:[],totalElements:0,totalPages:0}}}));
});

for (const path of ['/login','/jobseekers/login','/employers/login']) {
  test(`new shared login modal replaces old page at ${path}`,async ({page}) => {
    await page.goto(`${path}?oauth_error=provider_unavailable`);
    const dialog=page.getByTestId('auth-modal');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button',{name:'Sign in now',exact:true})).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText('Could not reach the sign-in provider');
    await expect(page.getByText('Account Sign In',{exact:true})).toHaveCount(0);
    for (const width of [390,1280]) {
      await page.setViewportSize({width,height:900});
      await expect(dialog).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await dialog.getByRole('button',{name:'Close authentication dialog'}).click();
    await expect(page).toHaveURL('http://localhost:3000/');
  });
}
