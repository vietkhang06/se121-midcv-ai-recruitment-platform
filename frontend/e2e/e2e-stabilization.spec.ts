import { test, expect, type Page } from '@playwright/test';
const env = process.env;
const api = env.MIDCV_E2E_API_URL || 'http://localhost:' + (env.MIDCV_QA_BACKEND_PORT || '8080');
// Route only this Chrome session to an isolated QA backend, preserving the FE origin.
const port = env.MIDCV_QA_BACKEND_PORT;
if (port) {
  if (!/^\d{1,5}$/.test(port)) throw Error('Invalid QA port');
  test.use({launchOptions: {args: ['--host-resolver-rules=MAP localhost:8080 127.0.0.1:' + port]}});
}
const job = env.MIDCV_E2E_HR_A_JOB_ID;
const app = env.MIDCV_E2E_HR_A_APPLICATION_ID;
const fresh = env.MIDCV_E2E_FRESH_JOB_ID;
const ranking = '/recruiter/jobs/' + job + '/ranking';
const detail = '/recruiter/applications/' + app;

async function login(page: Page, role: 'CANDIDATE' | 'HR_A' | 'DEMO') {
  const email = env['MIDCV_E2E_' + role + '_EMAIL'];
  const password = env['MIDCV_E2E_' + role + '_PASSWORD'];
  if (!email || !password || !job || !app) throw Error('Run reports/run_gk_full_qa.ps1 -Group STABLE with QA inputs');
  await page.goto('/login');
  const modal = page.getByTestId('auth-modal');
  await modal.locator('#auth-login-email').fill(email);
  await modal.locator('#auth-login-password').fill(password);
  await modal.getByRole('button', { name: 'Đăng nhập ngay' }).click();
  await expect(modal).toHaveCount(0);
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    localStorage.setItem('midcv_lang', location.pathname === '/jobs' ? 'en' : 'vi');
  });
});

test('01: Trang chủ và đường dẫn tìm việc', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('Tìm việc làm phù hợp');
  await expect(page.locator('a[href="/jobs"]:visible').first()).toBeVisible();
});

test('02: Lọc danh sách theo tiêu đề tin đã đăng', async ({page, request}) => {
  const res = await request.get(api + '/api/v1/jobs?page=0&size=20');
  const jobs = (await res.json()).data.content;
  const title = jobs[0].title;
  const other = jobs.find((j: {title:string}) => !j.title.includes(title)).title;

  await page.goto('/jobs');
  await expect(page.getByText(other, {exact:true}).first()).toBeVisible();
  await page.getByRole('textbox', {name:'Search keyword'}).fill(title);
  await expect(page.getByText(other, {exact:true})).toHaveCount(0);
  await expect(page.getByText(title, {exact:true}).first()).toBeVisible();
});

test('03: Chi tiết JD, xác thực công ty và yêu cầu', async ({page}) => {
  const result = page.waitForResponse(r => r.url().split('?')[0].endsWith('/api/v1/jobs/' + job) && r.request().method() === 'GET');
  await page.goto('/jobs/' + job);
  const response = await result;
  expect(response.status()).toBe(200);
  expect((await response.json()).data).toMatchObject({id:job, companyVerified:true});
  await expect(page.getByText('Doanh nghiệp xác thực')).toBeVisible();
  await expect(page.getByText('Yêu cầu ứng viên')).toBeVisible();
});

test.describe('Candidate', () => {
  test.beforeEach(async ({page}) => login(page,'CANDIDATE'));

  test('04: Mở Quick Apply và chọn CV', async ({page}) => {
    await page.goto('/jobs/' + fresh);
    await page.getByRole('button',{name:'Ứng tuyển',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'Ứng tuyển',exact:true});
    await expect(dialog.getByRole('combobox')).toHaveValue(/.+/);
    await expect(dialog.getByRole('button',{name:/Nộp đơn ứng tuyển/i})).toBeEnabled();
  });

  test('05: Hồ sơ tài khoản và liên kết thư viện nghề nghiệp', async ({page}) => {
    await page.goto('/candidate/profile');
    await expect(page.getByText(/Cập nhật thông tin liên hệ cơ bản/)).toBeVisible();
    await expect(page.getByRole('link',{name:'Mở Thư viện CV'})).toHaveAttribute('href','/candidate/cvs');
  });

  test('06: Trình chỉnh sửa thông tin và kỹ năng CV', async ({page}) => {
    await page.goto('/candidate/cvs/builder?edit=' + env.MIDCV_E2E_CV_ID);
    await expect(page.getByText('Thông tin cá nhân',{exact:true}).first()).toBeVisible();
    await expect(page.getByText(/Kỹ năng/).first()).toBeVisible();
  });

  test('07: Thư viện có CV của ứng viên', async ({page}) => {
    await page.goto('/candidate/cvs');
    await expect(page.locator('h1')).toContainText(/CV/);
    await expect(page.getByTestId('cv-card-' + env.MIDCV_E2E_CV_ID)).toBeVisible();
  });

  test('08: Mở đúng đơn đã nộp từ lịch sử', async ({page}) => {
    await page.goto('/candidate/applications');
    await page.locator('a[href="/candidate/applications/' + app + '"]').click();
    await expect(page.locator('body')).toContainText(app!);
  });
});

test.describe('HR', () => {
  test.beforeEach(async ({page}, info) => login(page,info.title.startsWith('16:') ? 'DEMO' : 'HR_A'));

  test('09: Dashboard có quyền tạo JD và xem pipeline', async ({page}) => {
    await page.goto('/recruiter');
    await expect(page.locator('a[href="/recruiter/jobs/new"]').first()).toBeVisible();
    await expect(page.locator('a[href="/recruiter/pipeline"]:visible').first()).toBeVisible();
  });

  test('10: Hồ sơ công ty đã xác minh', async ({page}) => {
    await page.goto('/recruiter/company');
    await expect(page.getByText(/đã xác minh|đã được xác minh/i).first()).toBeVisible();
  });

  test('11: Tạo JD có chức năng lưu nháp', async ({page}) => {
    await page.goto('/recruiter/jobs/new');
    await page.getByLabel('Tiêu đề vị trí tuyển dụng').fill('QA draft');
    await expect(page.getByRole('button',{name:'Lưu bản nháp'})).toBeEnabled();
  });

  test('12: Quản lý tin và mở danh sách đơn', async ({page}) => {
    await page.goto('/recruiter/jobs');
    await expect(page.locator('a[href^="/recruiter/jobs/"][href$="/applications"]').first()).toBeVisible();
    await expect(page.locator('a[href^="/recruiter/jobs/"][href$="/ranking"]').first()).toBeVisible();
  });

  test('13: Đơn đúng JD và liên kết xếp hạng', async ({page}) => {
    await page.goto('/recruiter/jobs/' + job + '/applications');
    await expect(page.locator('a[href="' + detail + '"]').first()).toBeVisible();
    await expect(page.locator('a[href="' + ranking + '"]').first()).toBeVisible();
  });

  test('14: Điểm và thứ hạng khớp API', async ({page}) => {
    const result = page.waitForResponse(r => r.url().includes('/jobs/' + job + '/rankings') && r.request().method() === 'GET');
    await page.goto(ranking);
    const items = (await (await result).json()).data.content;
    const entry = items.find((i:{applicationId:string}) => i.applicationId === app);
    expect(entry.overallScore).toEqual(expect.any(Number));
    const row = page.locator('tbody tr').filter({has: page.locator('a[href*="' + detail + '"]')});
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toContainText('#' + entry.rank);
    await expect(row).toContainText(entry.overallScore.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1}) + '%');
  });

  test('15: Giải thích điểm và nguồn GitHub chưa liên kết', async ({page}) => {
    await page.goto(detail);
    await expect(page.locator('body')).toContainText('Giải thích kết quả đối sánh');
    await expect(page.locator('body')).toContainText('Kỹ năng bắt buộc');
    await expect(page.locator('body')).toContainText('Chưa liên kết');
  });

  test('16: GitHub hiển thị theo quyền gói và dữ liệu inspection', async ({page}) => {
    const id = env.MIDCV_E2E_GITHUB_APP;
    if (!id) throw Error('Supply MIDCV_E2E_GITHUB_APP');
    const result = page.waitForResponse(r => r.url().includes('/applications/' + id + '/inspection') && r.request().method() === 'GET');
    await page.goto('/recruiter/applications/' + id);
    const response = await result;
    expect(response.status()).toBe(200);
    const inspection = (await response.json()).data;
    const access = env.MIDCV_E2E_GITHUB_PLAN || 'PRO';
    expect(['STANDARD', 'PRO']).toContain(access);
    if (access === 'STANDARD') {
      expect(inspection).toMatchObject({
        detailAccess: false, githubAssessment: null, evidences: null,
        githubScore: null, overallScore: null, matchFactors: null,
      });
      expect(inspection.matchClassification).toMatch(/^(PHU_HOP|CAN_NHAC|KHONG_PHU_HOP)$/);
      await expect(page.getByText('Gói Standard hiển thị phân loại đối sánh.', {exact:true})).toBeVisible();
      await expect(page.getByTestId('github-assessment')).toHaveCount(0);
      await expect(page.getByTestId('github-relevant-repos')).toHaveCount(0);
      return;
    }
    expect(inspection.detailAccess, 'Pro QA account must have inspection access').toBe(true);
    const gh = inspection.githubAssessment;
    expect(gh).toBeTruthy();
    expect(gh.connected).toBe(true);
    expect(gh.status).toBe('PUBLIC_ONLY');
    await expect(page.getByTestId('candidate-identifier')).toHaveAttribute('href','https://github.com/' + gh.username);
    await expect(page.getByTestId('github-status')).toBeVisible();
    const langs = Object.keys(gh.languageDistribution);
    expect(langs.length).toBeGreaterThan(0);
    expect(gh.repos.length).toBeGreaterThan(0);
    for (const lang of langs) await expect(page.getByTestId('github-language-distribution')).toContainText(lang);
    for (const repo of gh.repos) await expect(page.getByTestId('github-relevant-repos')).toContainText(repo.name);
    await page.getByTestId('github-assessment').scrollIntoViewIfNeeded();
  });

  test('17: So sánh hai ứng viên thật cùng JD', async ({page}) => {
    await page.goto(ranking);
    const rows = page.locator('tbody tr');
    await expect(rows.nth(1)).toBeVisible();
    const names = [];
    for (const index of [0,1]) {
      const row = rows.nth(index);
      const name = (await row.locator('a[href*="/recruiter/applications/"]').first().innerText()).trim();
      expect(name).toBeTruthy();
      names.push(name);
      await row.getByRole('button',{name:/^so sánh$/i}).click();
    }
    expect(new Set(names).size).toBe(2);
    await page.getByRole('button',{name:/So Sánh \(2/i}).click();
    const modal = page.getByTestId('candidate-compare-modal');
    await expect(modal).toBeVisible();
    for (const name of names) await expect(modal).toContainText(name);
  });
});
