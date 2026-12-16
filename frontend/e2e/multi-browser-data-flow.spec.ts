import { test, expect } from '@playwright/test';

const qaPort = process.env.MIDCV_QA_BACKEND_PORT;
if (qaPort) {
  if (!/^\d{1,5}$/.test(qaPort)) throw Error('Invalid QA port');
  test.use({ launchOptions: { args: ['--host-resolver-rules=MAP localhost:8080 127.0.0.1:' + qaPort] } });
}

test.describe('E2E Real Database Data Flow: Browser A & Browser B', () => {

  test('Cross-Browser Real Backend Verification: Browser B sees data created by Browser A in PostgreSQL', async ({ browser }) => {
    const configuredApi = process.env.MIDCV_E2E_API_URL;
    if (!configuredApi) throw new Error('Cần MIDCV_E2E_API_URL trỏ đến Backend dùng cơ sở dữ liệu thử.');
    const api = new URL(configuredApi);
    if (!['localhost', '127.0.0.1'].includes(api.hostname)) {
      throw new Error('Ca này chỉ ghi dữ liệu vào Backend thử trên máy local.');
    }
    // 1. Browser Context A (Simulating Browser A)
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();

    // Generate unique user credentials
    const timestamp = Date.now();
    const candidateEmail = `playwright_cand_${timestamp}@midcv.vn`;
    const password = 'SecurePassword123!';

    // Register candidate via real backend API
    const regRes = await pageA.request.post(new URL('/api/v1/auth/register/candidate', api).href, {
      data: {
        email: candidateEmail,
        password: password,
        fullName: `Candidate E2E ${timestamp}`,
        age: 26,
        targetIndustry: 'Technology',
        targetIndustries: ['Technology']
      }
    });
    expect(regRes.status()).toBe(201);
    // Production-like local setup sends the token to Mailpit, not the registration response.
    let verificationToken: string | undefined;
    for (let attempt = 0; attempt < 30 && !verificationToken; attempt++) {
      const inbox = await pageA.request.get('http://localhost:8025/api/v1/messages?limit=200');
      expect(inbox.ok()).toBeTruthy();
      const summary = await inbox.json();
      const message = summary.messages?.find((item: { To?: Array<{ Address?: string }> }) =>
        item.To?.some(recipient => recipient.Address?.toLowerCase() === candidateEmail.toLowerCase()));
      if (message?.ID) {
        const detail = await pageA.request.get(`http://localhost:8025/api/v1/message/${message.ID}`);
        expect(detail.ok()).toBeTruthy();
        const body = await detail.json();
        verificationToken = body.Text?.match(/verify-email\?token=([^\s&"'<>]+)/)?.[1];
      }
      if (!verificationToken) await new Promise(resolve => setTimeout(resolve, 500));
    }
    expect(verificationToken, 'Mailpit must contain the fresh verification email').toBeTruthy();

    // Verify email
    const verifyRes = await pageA.request.post(new URL('/api/v1/auth/verify-email', api).href, {
      data: { token: verificationToken }
    });
    expect(verifyRes.status()).toBe(200);

    // Login on real backend
    const loginRes = await pageA.request.post(new URL('/api/v1/auth/login', api).href, {
      data: { email: candidateEmail, password: password }
    });
    expect(loginRes.status()).toBe(200);
    const loginData = await loginRes.json();
    const token = loginData.data.accessToken;
    const user = { id: loginData.data.userId, email: candidateEmail, role: loginData.data.role };

    // In Browser A: Initialize local session and create CV
    await pageA.addInitScript(({ token, user }) => {
      window.localStorage.setItem('auth_token', token);
      window.localStorage.setItem('auth_user', JSON.stringify(user));
      window.localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
      window.localStorage.setItem('midcv_lang', 'vi');
    }, { token, user });

    // Create CV via real API
    const cvRes = await pageA.request.post(new URL('/api/v1/candidate/cvs', api).href, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        title: `Playwright CV Real DB ${timestamp}`,
        creationPath: 'BUILDER',
        targetIndustry: 'Technology',
        rawText: 'Java 17, Spring Boot, PostgreSQL, Docker, Microservices, Kafka.',
        isDefault: true
      }
    });
    expect(cvRes.status()).toBe(201);
    const cvJson = await cvRes.json();
    const createdCvId = cvJson.data.id;
    expect(createdCvId).toBeTruthy();

    // Navigate Browser A to Candidate CVs page
    await pageA.goto('/candidate/cvs');
    await expect(pageA.getByTestId('cv-card-' + createdCvId)).toContainText(`Playwright CV Real DB ${timestamp}`);

    // 2. Browser Context B (Simulating completely separate Browser B / incognito window)
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();

    // Browser B signs in through the real FE with the same newly verified account.
    await pageB.addInitScript(() => {
      window.localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
      window.localStorage.setItem('midcv_lang', 'vi');
    });
    await pageB.goto('/login?role=candidate');
    const loginDialog = pageB.getByTestId('auth-modal');
    await expect(loginDialog).toBeVisible();
    await loginDialog.locator('#auth-login-email').fill(candidateEmail);
    await loginDialog.locator('#auth-login-password').fill(password);
    await loginDialog.getByRole('button', { name: 'Đăng nhập ngay' }).click();
    await expect(pageB).toHaveURL(/\/candidate(?:\/|$)/);

    // Browser B reads the CV created by Browser A from the real backend.
    await pageB.goto('/candidate/cvs');

    // Browser B MUST see the exact CV created in Browser A, loaded from PostgreSQL!
    await expect(pageB.getByTestId('cv-card-' + createdCvId)).toContainText(`Playwright CV Real DB ${timestamp}`);

    await contextA.close();
    await contextB.close();
  });

});
