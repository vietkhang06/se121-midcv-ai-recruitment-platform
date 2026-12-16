import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-E2E-05 later CV version preserves submitted snapshot and HR recalculation uses application record', async ({ request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_CANDIDATE_EMAIL || !env.MIDCV_E2E_CANDIDATE_PASSWORD || !env.MIDCV_E2E_HR_A_EMAIL ||
    !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_CV_ID || !env.MIDCV_E2E_HR_A_APPLICATION_ID,
    'Supply isolated QA CV and already submitted application.');
  test.setTimeout(90_000);
  async function auth(email: string, password: string) {
    const response = await request.post(`${api}/auth/login`, { data: { email, password } });
    expect(response.status()).toBe(200);
    return { Authorization: `Bearer ${(await response.json()).data.accessToken}` };
  }
  const candidate = await auth(env.MIDCV_E2E_CANDIDATE_EMAIL!, env.MIDCV_E2E_CANDIDATE_PASSWORD!);
  const hr = await auth(env.MIDCV_E2E_HR_A_EMAIL!, env.MIDCV_E2E_HR_A_PASSWORD!);
  const cv = env.MIDCV_E2E_CV_ID!;
  const application = env.MIDCV_E2E_HR_A_APPLICATION_ID!;
  const appPath = `${api}/recruiter/applications/${application}`;
  const beforeResponse = await request.get(appPath, { headers: hr });
  expect(beforeResponse.status()).toBe(200);
  const before = (await beforeResponse.json()).data;
  expect(before.snapshot).toBeTruthy();
  const oldSnapshot = JSON.stringify(before.snapshot);
  const oldVersionId = before.appliedCvVersionId;
  const versionsBefore = await request.get(`${api}/candidate/cvs/${cv}/versions`, { headers: candidate });
  expect(versionsBefore.status()).toBe(200);
  const countBefore = (await versionsBefore.json()).data.length as number;

  const revision = await request.put(`${api}/candidate/cvs/${cv}/draft`, {
    headers: candidate, data: { summary: { content: `GK snapshot regression later version ${Date.now()} with Java and React.` } },
  });
  expect(revision.status()).toBe(200);
  expect((await request.post(`${api}/candidate/cvs/${cv}/confirm`, { headers: candidate })).status()).toBe(200);
  const versionsAfter = await request.get(`${api}/candidate/cvs/${cv}/versions`, { headers: candidate });
  expect(versionsAfter.status()).toBe(200);
  expect((await versionsAfter.json()).data.length).toBe(countBefore + 1);

  const recalculate = await request.post(`${api}/recruiter/applications/${application}/matching/recalculate`, { headers: hr });
  expect(recalculate.status()).toBe(200);
  const afterResponse = await request.get(appPath, { headers: hr });
  expect(afterResponse.status()).toBe(200);
  const after = (await afterResponse.json()).data;
  expect(after.appliedCvVersionId).toBe(oldVersionId);
  expect(JSON.stringify(after.snapshot)).toBe(oldSnapshot);
});
