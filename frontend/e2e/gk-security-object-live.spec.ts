import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';
const env = process.env;

test('GK-SEC-01 candidate and HR tenant cannot read foreign CV/file/application/snapshot', async ({ request }) => {
  const required = ['MIDCV_E2E_CANDIDATE_EMAIL', 'MIDCV_E2E_CANDIDATE_PASSWORD', 'MIDCV_E2E_CANDIDATE_B_EMAIL', 'MIDCV_E2E_CANDIDATE_B_PASSWORD',
    'MIDCV_E2E_HR_A_EMAIL', 'MIDCV_E2E_HR_A_PASSWORD', 'MIDCV_E2E_HR_B_EMAIL', 'MIDCV_E2E_HR_B_PASSWORD',
    'MIDCV_E2E_CV_ID', 'MIDCV_E2E_HR_A_APPLICATION_ID'];
  test.skip(required.some(key => !env[key]), 'Supply private isolated QA role credentials and object IDs.');
  async function token(prefix: string) {
    const response = await request.post(`${api}/auth/login`, { data: { email: env[`${prefix}_EMAIL`], password: env[`${prefix}_PASSWORD`] } });
    expect(response.status()).toBe(200);
    return (await response.json()).data.accessToken as string;
  }
  const [candidateA, candidateB, hrA, hrB] = await Promise.all([
    token('MIDCV_E2E_CANDIDATE'), token('MIDCV_E2E_CANDIDATE_B'), token('MIDCV_E2E_HR_A'), token('MIDCV_E2E_HR_B'),
  ]);
  const cvId = env.MIDCV_E2E_CV_ID!;
  const appId = env.MIDCV_E2E_HR_A_APPLICATION_ID!;
  async function status(path: string, access?: string) {
    return (await request.get(`${api}${path}`, { headers: access ? { Authorization: `Bearer ${access}` } : {} })).status();
  }
  const paths = [
    `/candidate/cvs/${cvId}`,
    `/candidate/cvs/${cvId}/review`,
    `/candidate/cvs/${cvId}/download/pdf`,
    `/candidate/applications/${appId}`,
  ];
  for (const path of paths) {
    expect(await status(path, candidateA), `Owner ${path}`).toBe(200);
    expect([403, 404]).toContain(await status(path, candidateB));
    expect([401, 403]).toContain(await status(path));
  }
  const recruiterPaths = [
    `/recruiter/applications/${appId}`,
    `/recruiter/applications/${appId}/cv-original`,
    `/recruiter/applications/${appId}/audit-logs?page=0&size=20`,
  ];
  for (const path of recruiterPaths) {
    expect(await status(path, hrA), `Owner tenant ${path}`).toBe(200);
    expect([403, 404]).toContain(await status(path, hrB));
    expect([401, 403]).toContain(await status(path, candidateA));
  }
});

test('GK-SEC-01 admin report list requires Admin role', async ({ request }) => {
  const required = ['MIDCV_E2E_ADMIN_EMAIL', 'MIDCV_E2E_ADMIN_PASSWORD', 'MIDCV_E2E_CANDIDATE_EMAIL', 'MIDCV_E2E_CANDIDATE_PASSWORD',
    'MIDCV_E2E_HR_A_EMAIL', 'MIDCV_E2E_HR_A_PASSWORD'];
  test.skip(required.some(key => !env[key]), 'Supply private Admin/Candidate/HR QA credentials.');
  async function token(prefix: string) {
    const response = await request.post(`${api}/auth/login`, { data: { email: env[`${prefix}_EMAIL`], password: env[`${prefix}_PASSWORD`] } });
    expect(response.status()).toBe(200);
    return (await response.json()).data.accessToken as string;
  }
  const [admin, candidate, hr] = await Promise.all([
    token('MIDCV_E2E_ADMIN'), token('MIDCV_E2E_CANDIDATE'), token('MIDCV_E2E_HR_A'),
  ]);
  const path = `${api}/admin/reports?page=0&size=1`;
  expect((await request.get(path, { headers: { Authorization: `Bearer ${admin}` } })).status()).toBe(200);
  expect((await request.get(path, { headers: { Authorization: `Bearer ${candidate}` } })).status()).toBe(403);
  expect((await request.get(path, { headers: { Authorization: `Bearer ${hr}` } })).status()).toBe(403);
  expect((await request.get(path)).status()).toBe(401);
});
