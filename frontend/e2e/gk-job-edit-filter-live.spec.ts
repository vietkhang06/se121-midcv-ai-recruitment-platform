import { expect, test } from '@playwright/test';

const api = 'http://localhost:8080/api/v1';

test('GK-JOB-01 edit a published job and find only its current public fields', async ({ page, request }) => {
  const { MIDCV_E2E_HR_A_EMAIL: email, MIDCV_E2E_HR_A_PASSWORD: password } = process.env;
  test.skip(!email || !password, 'Supply isolated HR QA credentials.');

  const login = await request.post(`${api}/auth/login`, { data: { email, password } });
  expect(login.status()).toBe(200);
  const headers = { Authorization: `Bearer ${(await login.json()).data.accessToken}` };
  const marker = Date.now();
  const base = {
    title: `GK Edit QA ${marker}`, industry: 'Technology', seniority: 'Mid-Level',
    employmentType: 'FULL_TIME', location: 'Da Nang', description: 'Initial QA job description.',
    vacancyCount: 2, applicationDeadline: '2099-12-31',
    requirements: [{ skillName: 'Python', type: 'REQUIRED', minYearsExp: 1 }],
  };
  const created = await request.post(`${api}/jobs/draft`, { headers, data: base });
  expect(created.status()).toBe(201);
  const id = (await created.json()).data.id as string;
  expect((await request.post(`${api}/jobs/${id}/publish`, { headers })).status()).toBe(200);

  const updated = { ...base, title: `${base.title} Updated`, location: 'Ha Noi', vacancyCount: 3 };
  const edit = await request.put(`${api}/jobs/${id}`, { headers, data: updated });
  expect(edit.status()).toBe(200);
  expect((await edit.json()).data.title).toBe(updated.title);
  const detail = await request.get(`${api}/jobs/${id}`);
  expect(detail.status()).toBe(200);
  expect((await detail.json()).data.location).toBe(updated.location);

  const search = await request.get(`${api}/jobs?query=${encodeURIComponent(updated.title)}&location=${encodeURIComponent(updated.location)}&page=0&size=20`);
  expect(search.status()).toBe(200);
  expect((await search.json()).data.content.some((row: { id: string }) => row.id === id)).toBe(true);
  const oldLocation = await request.get(`${api}/jobs?query=${encodeURIComponent(updated.title)}&location=Da%20Nang&page=0&size=20`);
  expect(oldLocation.status()).toBe(200);
  expect((await oldLocation.json()).data.content.some((row: { id: string }) => row.id === id)).toBe(false);

  await page.goto(`/jobs/${id}`);
  await expect(page.getByRole('heading', { name: updated.title })).toBeVisible();
  await expect(page.getByText(updated.location).first()).toBeVisible();
  expect((await request.post(`${api}/jobs/${id}/close`, { headers })).status()).toBe(200);
  const afterClose = await request.get(`${api}/jobs?query=${encodeURIComponent(updated.title)}&page=0&size=20`);
  expect((await afterClose.json()).data.content.some((row: { id: string }) => row.id === id)).toBe(false);
});
