import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-JOB-01 draft/past deadline/closed jobs reject applications in running Backend and FE', async ({ page, request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_HR_A_EMAIL || !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_CANDIDATE_EMAIL ||
    !env.MIDCV_E2E_CANDIDATE_PASSWORD || !env.MIDCV_E2E_CV_ID, 'Supply isolated HR/Candidate QA credentials and CV ID.');
  test.setTimeout(90_000);
  async function login(email: string, password: string) {
    const result = await request.post(`${api}/auth/login`, { data: { email, password } });
    expect(result.status()).toBe(200);
    return (await result.json()).data.accessToken as string;
  }
  const hr = await login(env.MIDCV_E2E_HR_A_EMAIL!, env.MIDCV_E2E_HR_A_PASSWORD!);
  const candidate = await login(env.MIDCV_E2E_CANDIDATE_EMAIL!, env.MIDCV_E2E_CANDIDATE_PASSWORD!);
  const hrHeader = { Authorization: `Bearer ${hr}` };
  const candidateHeader = { Authorization: `Bearer ${candidate}` };
  const stamp = Date.now();
  const body = {
    title: `GK Job Negative QA ${stamp}`, industry: 'Technology', seniority: 'Mid-Level',
    employmentType: 'FULL_TIME', location: 'Toàn quốc', description: 'Isolated job status QA.',
    vacancyCount: 2, applicationDeadline: '2099-12-31',
    requirements: [{ skillName: 'Python', type: 'REQUIRED', minYearsExp: 1 }],
  };
  const invalid = await request.post(`${api}/jobs/draft`, { headers: hrHeader, data: { ...body, title: `${body.title} expired`, applicationDeadline: '2000-01-01' } });
  // A draft may be saved, but a past deadline must never be publishable.
  if (invalid.status() === 201) {
    const expiredId = (await invalid.json()).data.id as string;
    const publish = await request.post(`${api}/jobs/${expiredId}/publish`, { headers: hrHeader });
    expect([400, 409, 422]).toContain(publish.status());
  } else expect([400, 422]).toContain(invalid.status());

  const created = await request.post(`${api}/jobs/draft`, { headers: hrHeader, data: body });
  expect(created.status()).toBe(201);
  const id = (await created.json()).data.id as string;
  async function apply() {
    return request.post(`${api}/candidate/applications`, { headers: candidateHeader, data: { jobId: id, cvId: env.MIDCV_E2E_CV_ID } });
  }
  expect([400, 409, 422]).toContain((await apply()).status());
  expect((await request.post(`${api}/jobs/${id}/publish`, { headers: hrHeader })).status()).toBe(200);
  await page.goto(`/jobs/${id}`);
  await expect(page.getByRole('heading', { name: body.title })).toBeVisible();
  expect((await request.post(`${api}/jobs/${id}/close`, { headers: hrHeader })).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ứng tuyển', exact: true })).toBeDisabled();
  expect([400, 409, 422]).toContain((await apply()).status());
});
