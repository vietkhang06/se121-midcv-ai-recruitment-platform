
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Execute the real client module with synthetic HTTP responses; this is not browser E2E.
const source = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
const sseSource = readFileSync(new URL('../src/lib/sse.ts', import.meta.url), 'utf8');

const sseJavascript = ts.transpileModule(sseSource, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
  },
}).outputText;

const sseUrl = `data:text/javascript;base64,${Buffer.from(sseJavascript).toString('base64')}`;

const scoreJavascript = ts.transpileModule(
  readFileSync(
    new URL('../src/lib/matchPresentation.ts', import.meta.url),
    'utf8'
  ),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    },
  }
).outputText;

const scoreUrl = `data:text/javascript;base64,${Buffer.from(scoreJavascript).toString('base64')}`;

const workflow = ts.transpileModule(
  readFileSync(
    new URL('../src/lib/applicationWorkflow.ts', import.meta.url),
    'utf8'
  ).replace("'./matchPresentation'", JSON.stringify(scoreUrl)),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    },
  }
).outputText;

const workflowUrl = `data:text/javascript;base64,${Buffer.from(workflow).toString('base64')}`;

const javascript = ts.transpileModule(
  source
    .replace("'./sse'", JSON.stringify(sseUrl))
    .replace("'@/lib/applicationWorkflow'", JSON.stringify(workflowUrl)),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    },
  }
).outputText;

const api = await import(
  `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`
);

const token = `fixture.${Buffer.from(
  JSON.stringify({ exp: Date.now() / 1000 + 3600 })
).toString('base64url')}.fixture`;

const storage = new Map([['auth_token', token]]);

globalThis.window = {
  dispatchEvent() {},
};

globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  removeItem: key => storage.delete(key),
  setItem: (key, value) => storage.set(key, value),
};

function response(data) {
  return new Response(
    JSON.stringify({ success: true, data }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );
}

for (const count of [0, 2]) {
  test(`recalculation accepts numeric count ${count}`, async () => {
    globalThis.fetch = async () => response(count);

    assert.deepEqual(
      await api.recalculateJobMatching('synthetic-job'),
      { recalculatedCount: count }
    );
  });
}

for (const invalid of [null, -1, 1.5, '2', {}]) {
  test(`recalculation rejects invalid count ${JSON.stringify(invalid)}`, async () => {
    globalThis.fetch = async () => response(invalid);

    await assert.rejects(() =>
      api.recalculateJobMatching('synthetic-job')
    );
  });
}

for (const version of [1, 2, 3, null]) {
  test(`application mapper preserves actual or unknown version ${version}`, async () => {
    globalThis.fetch = async () =>
      response({
        content: [
          {
            id: 'synthetic-application',
            jobId: 'synthetic-job',
            appliedCvId: 'cv-b',
            appliedCvVersionNumber: version,
            appliedCvVersionId: version == null ? null : 'version-b',
          },
        ],
      });

    const [app] = await api.realApiClient.fetchCandidateApplications();

    assert.equal(app.appliedCvVersion, version);

    assert.equal(
      app.appliedCvVersionId,
      version == null ? undefined : 'version-b'
    );
  });
}

test('catalog filters receive every page rather than only the first twenty jobs', async () => {
  const requests = [];

  globalThis.fetch = async url => {
    const page = Number(new URL(url).searchParams.get('page'));

    requests.push(page);

    return response({
      content: Array.from(
        { length: page === 0 ? 100 : 1 },
        (_, i) => ({
          id: String(page * 100 + i),
          title: 'Fixture job',
          status: 'PUBLISHED',
        })
      ),
      totalPages: 2,
      totalElements: 101,
    });
  };

  const jobs = await api.realApiClient.fetchJobCatalog();

  assert.equal(jobs.length, 101);
  assert.deepEqual(requests, [0, 1]);
});

test('job mapper preserves moderation state and stored responsibilities', () => {
  const job = api.mapBackendJobToFrontend({
    id: 'job-fixture',
    title: 'Java',
    status: 'SUSPENDED',
    responsibilities: ['Maintain REST APIs'],
  });

  assert.equal(job.status, 'SUSPENDED');

  assert.deepEqual(
    job.responsibilities,
    ['Maintain REST APIs']
  );
});

test('editing an existing job uses PUT and retains its published status', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const calls = [];

  globalThis.fetch = async (url, options) => {
    calls.push({
      url: String(url),
      method: options.method,
      body: JSON.parse(options.body),
    });

    return response({
      id,
      title: 'Updated JD',
      status: 'PUBLISHED',
      responsibilities: ['Review changes'],
    });
  };

  await api.realApiClient.saveJob({
    id,
    title: 'Updated JD',
    industry: 'OTHER',
    industryOther: 'Research',
    seniority: 'Senior',
    employmentType: 'FULL_TIME',
    responsibilities: ['Review changes'],
    requirements: [],
    status: 'PUBLISHED',
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');

  assert.ok(
    calls[0].url.endsWith(`/api/v1/jobs/${id}`)
  );

  assert.deepEqual(
    calls[0].body.responsibilities,
    ['Review changes']
  );

  assert.equal(
    calls[0].body.industryOther,
    'Research'
  );
});

test('recruiter job list reads every advertised page', async () => {
  const calls = [];

  globalThis.fetch = async url => {
    calls.push(String(url));

    const page = Number(
      new URL(url).searchParams.get('page')
    );

    return response({
      content: [
        {
          id: `page-${page}`,
          title: 'Job',
          status: 'DRAFT',
        },
      ],
      totalPages: 2,
    });
  };

  const jobs = await api.realApiClient.fetchRecruiterJobs();

  assert.equal(calls.length, 2);

  assert.deepEqual(
    jobs.map(j => j.id),
    ['page-0', 'page-1']
  );
});

test('admin users use one server page and preserve deactivated status', async () => {
  const calls = [];

  globalThis.fetch = async url => {
    calls.push(String(url));

    return response({
      content: [
        {
          id: 'hr-fixture',
          role: 'HR',
          isActive: false,
          accountStatus: 'DEACTIVATED',
        },
      ],
      totalElements: 1,
      totalPages: 1,
    });
  };

  const result = await api.adminApi.getUsers({
    role: 'RECRUITER',
    status: 'DEACTIVATED',
    page: 2,
    size: 10,
  });

  assert.equal(calls.length, 1);

  const url = new URL(calls[0]);

  assert.ok(url.pathname.endsWith('/admin/users'));
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('role'), 'HR');
  assert.equal(url.searchParams.get('accountStatus'), 'DEACTIVATED');

  assert.equal(
    result.content[0].accountStatus,
    'DEACTIVATED'
  );

  assert.equal(
    result.content[0].role,
    'RECRUITER'
  );
});

test('application uses closed Marketing JD data and rejects legacy company status', async () => {
  globalThis.fetch = async () =>
    response({
      content: [
        {
          id: 'app-1',
          jobId: 'job-1',
          appliedAt: '2026-11-22T12:00:00Z',
          status: 'UNDER_REVIEW',
          job: {
            title: 'Marketing',
            industry: 'Marketing',
            employmentType: 'PART_TIME',
            status: 'CLOSED',
            publishedAt: '2026-11-17T12:00:00Z',
            companyVerified: false,
            salaryMin: null,
            salaryMax: 5000000,
          },
        },
      ],
    });

  const [application] = await api.fetchCandidateApplications();

  assert.equal(application.status, 'UNKNOWN');

  assert.deepEqual(
    Object.fromEntries(
      Object.entries(application.job).filter(
        ([, val]) => val !== undefined
      )
    ),
    {
      id: 'job-1',
      title: 'Marketing',
      status: 'CLOSED',
      industry: 'Marketing',
      employmentType: 'PART_TIME',
      publishedDate: '2026-11-17',
      companyVerified: false,
      salaryMin: null,
      salaryMax: 5000000,
    }
  );
});

test('inspection preserves application-bound GitHub evidence and ownership without fabricating a score', async () => {
  globalThis.fetch = async () =>
    response({
      applicationId: 'app-github',
      calculationStatus: 'PGVECTOR_READY',
      coreScore: 80,
      overallScore: 80,
      githubScore: null,
      githubScoreActive: false,
      githubAssessment: {
        connected: true,
        status: 'PUBLIC_ONLY',
        ownershipStatus: 'UNVERIFIED_PUBLIC',
        scoringEligible: false,
        username: 'fixture',
        fetchedAt: '2026-11-22T00:00:00Z',
        scanScope: 'public only',
        repos: [
          {
            name: 'java',
            url: 'https://github.com/fixture/java',
          },
        ],
      },
    });

  const data = await api.realApiClient.fetchMatchInspection('app-github');

  assert.equal(data.githubScore, null);
  assert.equal(data.githubAssessment.ownershipStatus, 'UNVERIFIED_PUBLIC');
  assert.equal(data.githubAssessment.scoringEligible, false);
  assert.equal(data.githubAssessment.status, 'PUBLIC_ONLY');
  assert.equal(
    data.githubAssessment.repos[0].url,
    'https://github.com/fixture/java'
  );
  assert.equal(
    data.githubAssessment.fetchedAt,
    '2026-11-22T00:00:00Z'
  );
});

test('inspection keeps unknown requirement evidence distinct from missing', async () => {
  globalThis.fetch = async () => response({
    applicationId: 'app-unknown-skills',
    requiredSkillsStatus: [
      { skillName: 'Java', status: 'PENDING' },
      { skillName: 'Spring', status: null },
      { skillName: 'Docker', status: 'MISSING' },
    ],
  });
  const data = await api.realApiClient.fetchMatchInspection('app-unknown-skills');
  assert.deepEqual(data.requiredSkillsStatus.map(item => item.status), ['UNKNOWN', 'UNKNOWN', 'MISSING']);
});

test('application submission accepts the real ID and consent returned by the server', async () => {
  let body;

  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);

    return response({
      id: 'server-app',
      jobId: 'job-a',
      appliedCvId: 'cv-a',
      status: 'SUBMITTED',
      aiAnalysisConsent: false,
    });
  };

  const result = await api.realApiClient.submitApplication({
    id: '',
    job: {
      id: 'job-a',
    },
    appliedCvId: 'cv-a',
    aiAnalysisConsent: false,
  });

  assert.equal(result.id, 'server-app');
  assert.equal(result.aiAnalysisConsent, false);

  assert.deepEqual(body, {
    jobId: 'job-a',
    cvId: 'cv-a',
    aiAnalysisConsent: false,
  });
});

test('invalid submission identity cannot become a success with a fabricated ID', async () => {
  for (const data of [
    {
      jobId: 'job-a',
    },
    {
      id: '',
      jobId: 'job-a',
    },
    {
      id: 'server-app',
      jobId: 'other-job',
    },
  ]) {
    globalThis.fetch = async () => response(data);

    await assert.rejects(
      () =>
        api.realApiClient.submitApplication({
          id: '',
          job: {
            id: 'job-a',
          },
          appliedCvId: 'cv-a',
        }),
      /Invalid application response/
    );
  }
});
