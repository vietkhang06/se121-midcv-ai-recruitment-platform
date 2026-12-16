import { expect, test } from '@playwright/test';

const backend = new URL(process.env.MIDCV_E2E_API_URL || 'http://localhost:8080');
const api = backend.origin + '/api/v1';

test('GK-E2E-05 later CV version preserves submitted snapshot and HR recalculation uses application record', async ({ request }) => {
  const env = process.env;
  test.skip(!env.MIDCV_E2E_CANDIDATE_EMAIL || !env.MIDCV_E2E_CANDIDATE_PASSWORD || !env.MIDCV_E2E_HR_A_EMAIL ||
    !env.MIDCV_E2E_HR_A_PASSWORD || !env.MIDCV_E2E_CV_ID || !env.MIDCV_E2E_HR_A_APPLICATION_ID,
    'Supply isolated QA CV and already submitted application.');
  expect(['localhost', '127.0.0.1']).toContain(backend.hostname);
  test.setTimeout(180_000);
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
  expect(before.appliedCvId).toBe(cv);
  const submitted = {
    applicationId: application,
    cvVersionId: before.appliedCvVersionId,
    jdVersionId: before.appliedJdVersionId,
  };
  expect(submitted.cvVersionId).toBeTruthy();
  expect(submitted.jdVersionId).toBeTruthy();
  const oldVersionId = before.appliedCvVersionId;
  const versionsBefore = await request.get(`${api}/candidate/cvs/${cv}/versions`, { headers: candidate });
  expect(versionsBefore.status()).toBe(200);
  const versions = (await versionsBefore.json()).data as { version_id: string }[];
  expect(versions.map(v => v.version_id)).toContain(submitted.cvVersionId);

  const revision = await request.put(`${api}/candidate/cvs/${cv}/draft`, {
    headers: candidate, data: { summary: { content: `GK snapshot regression later version ${Date.now()} with Java and React.` } },
  });
  expect(revision.status()).toBe(200);
  expect((await request.post(`${api}/candidate/cvs/${cv}/confirm`, { headers: candidate })).status()).toBe(200);
  const versionsAfter = await request.get(`${api}/candidate/cvs/${cv}/versions`, { headers: candidate });
  expect(versionsAfter.status()).toBe(200);
  const updated = (await versionsAfter.json()).data as { version_id: string }[];
  expect(updated).toHaveLength(versions.length + 1);
  const added = updated.filter(v => !versions.some(old => old.version_id === v.version_id));
  expect(added).toHaveLength(1);
  expect(added[0].version_id).toBeTruthy();
  expect(added[0].version_id).not.toBe(submitted.cvVersionId);

  const recalculate = await request.post(`${api}/recruiter/applications/${application}/matching/recalculate`, { headers: hr });
  expect(recalculate.status()).toBe(200);
  // This endpoint returns the persisted result synchronously. Check the HR read model separately.
  const saved = (await recalculate.json()).data;
  expect(saved).toMatchObject({ applicationId: application, status: 'PGVECTOR_READY', overallScore: expect.any(Number) });
  await expect.poll(async () => {
    const response = await request.get(api + '/matching/applications/' + application + '/inspection', { headers: hr });
    expect(response.status()).toBe(200);
    const inspection = (await response.json()).data;
    return {
      applicationId: inspection.applicationId, cvVersionId: inspection.cvVersionId,
      jdVersionId: inspection.jdVersionId, calculationStatus: inspection.calculationStatus,
      overallScore: inspection.overallScore, detailAccess: inspection.detailAccess,
    };
  }, { timeout: 90_000, intervals: [500, 1000, 2000, 5000] }).toEqual({
    ...submitted, calculationStatus: 'PGVECTOR_READY', overallScore: saved.overallScore, detailAccess: true,
  });
  const afterResponse = await request.get(appPath, { headers: hr });
  expect(afterResponse.status()).toBe(200);
  const after = (await afterResponse.json()).data;
  expect(after.appliedCvVersionId).toBe(oldVersionId);
  expect(after.appliedJdVersionId).toBe(submitted.jdVersionId);
  expect(after.snapshot).toEqual(before.snapshot);
});
