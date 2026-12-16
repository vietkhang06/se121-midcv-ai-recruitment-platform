import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';
const mailpit = 'http://localhost:8025/api/v1';

test('GK-AUTH-01 fresh Candidate reset through FE revokes old session and consumes link', async ({ page, request }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const email = `gk.reset.${stamp}@example.test`;
  const oldPassword = `GkOld${stamp}!`;
  const newPassword = `GkNew${stamp}!`;
  const registration = await request.post(`${api}/auth/register/candidate`, {
    data: { email, password: oldPassword, fullName: 'GK Reset QA', targetIndustry: 'Technology' },
  });
  expect(registration.status()).toBe(201);

  async function mailToken(pattern: RegExp) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const inbox = await request.get(`${mailpit}/messages?limit=200`);
      expect(inbox.ok()).toBeTruthy();
      const item = (await inbox.json()).messages?.find((message: { To?: Array<{ Address?: string }> }) =>
        message.To?.some(address => address.Address?.toLowerCase() === email));
      if (item?.ID) {
        const detail = await request.get(`${mailpit}/message/${item.ID}`);
        const token = (await detail.json()).Text?.match(pattern)?.[1];
        if (token) return token as string;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('QA mail token not found');
  }

  const verifyToken = await mailToken(/verify-email\?token=([^\s&"'<>]+)/);
  expect((await request.post(`${api}/auth/verify-email`, { data: { token: verifyToken } })).status()).toBe(200);
  const originalLogin = await request.post(`${api}/auth/login`, { data: { email, password: oldPassword } });
  expect(originalLogin.status()).toBe(200);
  const oldAccess = (await originalLogin.json()).data.accessToken as string;
  expect((await request.get(`${api}/candidate/cvs`, { headers: { Authorization: `Bearer ${oldAccess}` } })).status()).toBe(200);

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Gửi liên kết' }).click();
  await expect(page.getByRole('status')).toContainText('liên kết');

  let resetToken: string | undefined;
  for (let attempt = 0; attempt < 30 && !resetToken; attempt++) {
    const inbox = await request.get(`${mailpit}/messages?limit=200`);
    const messages = (await inbox.json()).messages ?? [];
    for (const item of messages) {
      if (!item.To?.some((address: { Address?: string }) => address.Address?.toLowerCase() === email)) continue;
      const detail = await request.get(`${mailpit}/message/${item.ID}`);
      resetToken = (await detail.json()).Text?.match(/reset-password\?token=([^\s&"'<>]+)/)?.[1];
      if (resetToken) break;
    }
    if (!resetToken) await new Promise(resolve => setTimeout(resolve, 500));
  }
  expect(resetToken).toBeTruthy();
  await page.goto(`/reset-password?token=${encodeURIComponent(resetToken!)}`);
  await page.getByLabel('Mật khẩu mới').fill(newPassword);
  await page.getByLabel('Xác nhận mật khẩu').fill(newPassword);
  await page.getByRole('button', { name: 'Lưu mật khẩu' }).click();
  await expect(page.getByRole('status')).toContainText('Đã cập nhật');
  expect((await request.get(`${api}/candidate/cvs`, { headers: { Authorization: `Bearer ${oldAccess}` } })).status()).toBe(401);
  expect((await request.post(`${api}/auth/login`, { data: { email, password: oldPassword } })).status()).toBe(401);
  expect((await request.post(`${api}/auth/login`, { data: { email, password: newPassword } })).status()).toBe(200);
  expect((await request.post(`${api}/auth/reset-password`, { data: { token: resetToken, password: `GkAgain${stamp}!` } })).status()).toBe(400);
});
