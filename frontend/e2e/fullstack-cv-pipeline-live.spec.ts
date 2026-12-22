import { test, expect, type APIRequestContext } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type Credentials = { email: string; password: string };
type Session = { accessToken: string; refreshToken: string };

const apiBase = (process.env.MIDCV_E2E_API_URL ?? '').replace(/\/$/, '');
const candidate: Credentials | null = process.env.MIDCV_E2E_CANDIDATE_EMAIL && process.env.MIDCV_E2E_CANDIDATE_PASSWORD
  ? { email: process.env.MIDCV_E2E_CANDIDATE_EMAIL.trim(), password: process.env.MIDCV_E2E_CANDIDATE_PASSWORD }
  : null;
const hr: Credentials | null = process.env.MIDCV_E2E_HR_A_EMAIL && process.env.MIDCV_E2E_HR_A_PASSWORD
  ? { email: process.env.MIDCV_E2E_HR_A_EMAIL.trim(), password: process.env.MIDCV_E2E_HR_A_PASSWORD }
  : null;
const jobId = process.env.MIDCV_E2E_CV_PIPELINE_JOB_ID?.trim();
const liveEnabled = process.env.MIDCV_E2E_CV_PIPELINE === '1' && Boolean(candidate && hr && jobId);

async function login(request: APIRequestContext, credentials: Credentials): Promise<Session> {
  if (!apiBase) throw new Error('Cần MIDCV_E2E_API_URL của Backend thử trước khi đăng nhập.');
  const response = await request.post(`${apiBase}/api/v1/auth/login`, {
    data: credentials,
    timeout: 20_000,
  });
  expect(response.status(), `Login failed for ${credentials.email}`).toBe(200);
  const data = await bodyData(response);
  if (!data?.accessToken || !data.refreshToken) {
    throw new Error('Login returned no usable access and refresh tokens.');
  }
  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Typed projection of fields exercised by this live acceptance test only.
// Values are read from actual HTTP responses, never synthesized as fixtures.
type LiveResponseData = {
  accessToken?: string; refreshToken?: string;
  cvId?: string; id?: string; status?: string; errorCode?: string;
  aiScoringAvailable?: boolean; aiProcessingStatus?: string;
  message?: string; correlationId?: string; rawText?: string;
  structured?: unknown; version_id?: string; title?: string;
  extractionMethod?: string; ocrCorrectionStatus?: string;
  ocrCorrections?: unknown[];
  content?: Array<{ id?: string; jobId?: string; applicationId?: string; aiScoringAvailable?: boolean; aiProcessingStatus?: string; overallScore?: number | null; coreScore?: number | null; githubScore?: number | null; status?: string; calculationStatus?: string }>;
};

async function bodyData(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<LiveResponseData | null> {
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new Error('Unexpected API response: missing data envelope.');
  }
  const data = payload.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return data as LiveResponseData;
}

test.describe('W4-QA-01 — real CV processing to HR ranking (no API mocks)', () => {
  test.skip(!liveEnabled,
    'Set MIDCV_E2E_CV_PIPELINE=1, candidate/HR credentials and a fresh published MIDCV_E2E_CV_PIPELINE_JOB_ID. This test creates a real CV and application.');

  test('uploads a real PDF, waits for AI Worker, confirms CV and verifies HR ranking', async ({ request }) => {
    test.setTimeout(8 * 60 * 1000);
    const candidateSession = await login(request, candidate!);
    const hrSession = await login(request, hr!);
    const jobResponse = await request.get(`${apiBase}/api/v1/jobs/${jobId}`, { timeout: 20_000 });
    expect(jobResponse.status(), 'Configured target job must exist and be publicly readable').toBe(200);

    // The target job is intentionally one-use per candidate. Avoid hiding a duplicate-application failure.
    const priorApplications = await request.get(`${apiBase}/api/v1/candidate/applications?page=0&size=100`, {
      headers: auth(candidateSession.accessToken), timeout: 20_000,
    });
    expect(priorApplications.status()).toBe(200);
    const priorPage = await bodyData(priorApplications);
    const priorItems = Array.isArray(priorPage?.content) ? priorPage.content : [];
    expect(priorItems.some((item) => String(item.jobId) === jobId),
      'Use a fresh published test job; candidate already has an application for this job').toBe(false);

    const fixturePath = resolve(__dirname, '../../test-fixtures/synthetic/01_single_column_tech_cv.pdf');
    const fixture = await readFile(fixturePath);
    const upload = await request.post(`${apiBase}/api/v1/candidate/cvs/upload`, {
      headers: auth(candidateSession.accessToken),
      multipart: {
        file: { name: 'midcv-live-acceptance.pdf', mimeType: 'application/pdf', buffer: fixture },
        title: `Live CV acceptance ${new Date().toISOString()}`,
        targetIndustry: 'Technology',
        isDefault: 'true',
      },
      timeout: 60_000,
    });
    expect(upload.status(), `Real CV upload failed: ${await upload.text()}`).toBe(202);
    const uploaded = await bodyData(upload);
    const cvId = String(uploaded?.cvId || uploaded?.id || '');
    expect(cvId, 'Upload response must contain cvId').toMatch(/^[0-9a-f-]{36}$/i);

    let processing: LiveResponseData | null = null;
    let ready = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const response = await request.get(`${apiBase}/api/v1/candidate/cvs/${cvId}/processing-status`, {
        headers: auth(candidateSession.accessToken), timeout: 20_000,
      });
      expect(response.status(), 'Candidate must be able to read their own CV processing status').toBe(200);
      processing = await bodyData(response);
      if (processing?.status === 'COMPLETED' || processing?.status === 'CONFIRMED') { ready = true; break; }
      if (processing?.status === 'FAILED') {
        throw new Error(`AI Worker pipeline failed (${processing.errorCode || 'unknown'}): ${processing.message || 'no message'}; correlation=${processing.correlationId || 'n/a'}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 4_000));
    }
    expect(ready, `CV extraction did not reach review-ready state. Last status: ${JSON.stringify(processing)}`).toBe(true);

    const review = await request.get(`${apiBase}/api/v1/candidate/cvs/${cvId}/review`, {
      headers: auth(candidateSession.accessToken), timeout: 20_000,
    });
    expect(review.status(), `CV review endpoint failed: ${await review.text()}`).toBe(200);
    const reviewData = await bodyData(review);
    expect(String(reviewData?.rawText || '').trim().length, 'OCR/native extraction must produce non-empty raw text').toBeGreaterThan(30);
    expect(reviewData?.structured, 'LLM structuring must return structured CV fields').toBeTruthy();

    const draft = await request.get(`${apiBase}/api/v1/candidate/cvs/${cvId}/draft`, {
      headers: auth(candidateSession.accessToken), timeout: 20_000,
    });
    expect(draft.status()).toBe(200);
    const draftData = await bodyData(draft);

    if (draftData === null) {
      throw new Error('CV draft endpoint returned null data.');
    }

    expect(draftData.version_id).toBeTruthy();

    const saveDraft = await request.put(
      `${apiBase}/api/v1/candidate/cvs/${cvId}/draft`,
      {
        headers: auth(candidateSession.accessToken),
        data: { title: draftData.title || 'Live acceptance CV' },
        timeout: 20_000,
      }
    );
    expect(saveDraft.status(), `Saving extracted CV draft failed: ${await saveDraft.text()}`).toBe(200);

    const confirm = await request.post(`${apiBase}/api/v1/candidate/cvs/${cvId}/confirm`, {
      headers: auth(candidateSession.accessToken), timeout: 20_000,
    });
    expect(confirm.status(), `CV confirmation failed: ${await confirm.text()}`).toBe(200);

    const application = await request.post(`${apiBase}/api/v1/candidate/applications`, {
      headers: auth(candidateSession.accessToken),
      data: { jobId, cvId }, timeout: 60_000,
    });
    expect(application.status(), `Application submission or matching persistence failed: ${await application.text()}`).toBe(201);
    const applicationData = await bodyData(application);
    const applicationId = String(applicationData?.id || '');
    expect(applicationId).toMatch(/^[0-9a-f-]{36}$/i);

    const hrApplications = await request.get(`${apiBase}/api/v1/recruiter/jobs/${jobId}/applications?page=0&size=100`, {
      headers: auth(hrSession.accessToken), timeout: 30_000,
    });
    expect(hrApplications.status()).toBe(200);
    const hrPage = await bodyData(hrApplications);
    const submitted = hrPage?.content?.find((item) => String(item.id) === applicationId);
    expect(submitted, 'Recruiter must see the submitted application').toBeTruthy();
    if (submitted?.aiScoringAvailable === false) {
      expect(submitted.aiProcessingStatus).toBe('PACKAGE_NOT_ELIGIBLE');
      expect(process.env.MIDCV_E2E_REQUIRE_RANKING, 'Use an AI-eligible QA job to verify ranking').not.toBe('1');
      test.info().annotations.push({ type: 'scope', description: 'Package ineligible. No ranking was produced.' });
      return;
    }

    let ranked: NonNullable<LiveResponseData['content']>[number] | undefined;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const ranking = await request.get(`${apiBase}/api/v1/matching/jobs/${jobId}/rankings?page=0&size=100`, {
        headers: auth(hrSession.accessToken), timeout: 30_000,
      });
      expect(ranking.status(), `HR ranking endpoint failed: ${await ranking.text()}`).toBe(200);
      const rankingData = await bodyData(ranking);
      ranked = rankingData?.content?.find((item) => String(item.applicationId) === applicationId);
      if (ranked?.calculationStatus === 'PGVECTOR_READY') break;
      await new Promise((resolve) => setTimeout(resolve, 4_000));
    }
    expect(ranked?.calculationStatus,
      `Application ${applicationId} did not reach PGVECTOR_READY; last ranking status=${ranked?.calculationStatus || 'absent'}`).toBe('PGVECTOR_READY');
    if (ranked?.overallScore == null) {
      expect(ranked?.coreScore, 'Standard plan must redact the score breakdown').toBeNull();
      expect(ranked?.githubScore, 'Standard plan must redact the score breakdown').toBeNull();
    } else {
      expect(Number(ranked.overallScore)).toBeGreaterThanOrEqual(0);
      expect(Number(ranked.overallScore)).toBeLessThanOrEqual(100);
    }

    const inspection = await request.get(`${apiBase}/api/v1/matching/applications/${applicationId}/inspection`, {
      headers: auth(hrSession.accessToken), timeout: 30_000,
    });
    expect(inspection.status(), `HR match inspection failed: ${await inspection.text()}`).toBe(200);
    const inspectionData = await bodyData(inspection);
    expect(inspectionData).toBeTruthy();
  });
});

const ocrLiveEnabled = process.env.MIDCV_E2E_OCR_CORRECTION === '1' && Boolean(candidate);

test.describe('W3-AI-01 — live Vietnamese OCR correction persistence (no API mocks)', () => {
  test.skip(!ocrLiveEnabled,
    'Set MIDCV_E2E_OCR_CORRECTION=1 and candidate credentials. This test uploads one real Vietnamese image CV and creates a CV record.');

  test('runs Vietnamese image OCR and exposes correction review metadata', async ({ request }) => {
    test.setTimeout(8 * 60 * 1000);
    const candidateSession = await login(request, candidate!);
    const fixturePath = resolve(__dirname, '../../test-fixtures/ocr/cv_vietnamese.png');
    const fixture = await readFile(fixturePath);
    const upload = await request.post(`${apiBase}/api/v1/candidate/cvs/upload`, {
      headers: auth(candidateSession.accessToken),
      multipart: {
        file: { name: 'midcv-vietnamese-ocr-acceptance.png', mimeType: 'image/png', buffer: fixture },
        title: `Vietnamese OCR acceptance ${new Date().toISOString()}`,
        targetIndustry: 'Technology',
        isDefault: 'false',
      },
      timeout: 60_000,
    });
    expect(upload.status(), `Vietnamese OCR upload failed: ${await upload.text()}`).toBe(202);
    const uploaded = await bodyData(upload);
    const cvId = String(uploaded?.cvId || uploaded?.id || '');
    expect(cvId).toMatch(/^[0-9a-f-]{36}$/i);

    let processing: LiveResponseData | null = null;
    let ready = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const response = await request.get(`${apiBase}/api/v1/candidate/cvs/${cvId}/processing-status`, {
        headers: auth(candidateSession.accessToken), timeout: 20_000,
      });
      expect(response.status()).toBe(200);
      processing = await bodyData(response);
      if (processing?.status === 'COMPLETED' || processing?.status === 'CONFIRMED') { ready = true; break; }
      if (processing?.status === 'FAILED') {
        throw new Error(`Vietnamese OCR pipeline failed (${processing.errorCode || 'unknown'}): ${processing.message || 'no message'}; correlation=${processing.correlationId || 'n/a'}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 4_000));
    }
    expect(ready, `Vietnamese OCR did not finish: ${JSON.stringify(processing)}`).toBe(true);

    const reviewResponse = await request.get(`${apiBase}/api/v1/candidate/cvs/${cvId}/review`, {
      headers: auth(candidateSession.accessToken), timeout: 20_000,
    });
    expect(reviewResponse.status(), `OCR review endpoint failed: ${await reviewResponse.text()}`).toBe(200);
    const review = await bodyData(reviewResponse);
    expect(String(review?.extractionMethod || '')).toMatch(/ocr/i);
    expect(String(review?.rawText || '').trim().length).toBeGreaterThan(30);
    expect(typeof review?.ocrCorrectionStatus, 'OCR correction result must survive worker persistence and review projection').toBe('string');
    expect(Array.isArray(review?.ocrCorrections), 'Candidate review must expose human-checkable OCR suggestions').toBe(true);
  });
});
