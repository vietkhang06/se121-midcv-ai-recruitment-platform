import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const api = process.env.MIDCV_UI_ACCEPTANCE_API;
const password = process.env.MIDCV_UI_ACCEPTANCE_PASSWORD;

for (const fixture of [
  { role: 'CANDIDATE', scope: 'candidate', email: 'standard.integration@example.test', plan: 'CANDIDATE_PRO', amount: 49000 },
  { role: 'RECRUITER', scope: 'recruiter', email: 'hr.fptsoftware@example.test', plan: 'RECRUITER_PRO', amount: 199000 },
]) {
  test(`Gói ${fixture.scope} và checkout khi MoMo chưa bật`, async ({ page, request }, info) => {
    test.skip(!api || !password, 'Cần Backend PostgreSQL và tài khoản kiểm thử local.');
    const login = await request.post(`${api}/api/v1/auth/login`, { data: { email: fixture.email, password } });
    expect(login.ok()).toBeTruthy();
    const { data } = await login.json();
    const headers = { Authorization: `Bearer ${data.accessToken}` };
    const billingResponse = await request.get(`${api}/api/v1/billing`, { headers });
    expect(billingResponse.ok()).toBeTruthy();
    const { data: billing } = await billingResponse.json();
    expect(billing.sandbox).toBe(false);
    expect(billing.plans.find((plan: { code: string }) => plan.code === fixture.plan)).toMatchObject({
      amountVnd: fixture.amount, durationDays: 30,
    });
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('auth_token', token);
      localStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem('midcv_lang', 'vi');
      localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    }, { token: data.accessToken, user: { id: data.userId, role: fixture.role, email: fixture.email, fullName: 'Tài khoản kiểm thử' } });
    const width = fixture.role === 'RECRUITER' ? 390 : 1440;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${fixture.scope}/account?tab=plan`);
    await expect(page.getByRole('heading', { name: 'Gói tài khoản' })).toBeVisible();
    await expect(page.getByText('Đang sử dụng', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nâng cấp lên Pro' })).toBeDisabled();
    await page.getByRole('button', { name: 'Xem chi tiết thanh toán' }).click();
    await expect(page.getByRole('heading', { name: 'Thanh toán gói Pro' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Tạo đơn và mở MoMo Test' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`checkout-${fixture.scope}.png`), fullPage: true });

    const create = await request.post(`${api}/api/v1/billing/orders`, {
      headers, data: { requestId: randomUUID(), planCode: fixture.plan },
    });
    expect(create.ok()).toBe(false);
    const { data: after } = await (await request.get(`${api}/api/v1/billing`, { headers })).json();
    expect(after.orders).toHaveLength(billing.orders.length);
    expect(after.current).toEqual(billing.current);
    await page.getByRole('button', { name: 'Quay lại danh sách gói' }).click();
    if (fixture.role === 'RECRUITER') {
      await page.locator('#subscription').getByRole('link', { name: 'Dịch vụ & Credit', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Ví credit doanh nghiệp' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Dịch vụ theo từng tin tuyển dụng' })).toBeVisible();
      await page.screenshot({ path: info.outputPath('dich-vu-credit.png'), fullPage: true });
    } else {
      const quota = await request.get(`${api}/api/v1/candidate/cvs/quota`, { headers });
      expect((await quota.json()).data.maxLimit).toBe(5);
      expect((await request.get(`${api}/api/v1/recruiter/services`, { headers })).status()).toBe(403);
    }
  });
}
