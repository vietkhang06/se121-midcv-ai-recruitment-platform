import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('candidate navigation order is consistent in desktop and mobile markup', () => {
  const navbar = read('../src/components/layout/Navbar.tsx');
  const dashboardLinks = [...navbar.matchAll(/href="\/candidate"/g)].map((match) => match.index);
  const desktopJobs = navbar.indexOf('<JobNavigation active=');
  const mobileJobs = navbar.indexOf('<JobNavigation mobile candidate ');
  assert.equal(dashboardLinks.length, 2);
  assert.ok(desktopJobs >= 0 && mobileJobs >= 0);
  assert.ok(dashboardLinks[0] < desktopJobs, 'desktop candidate link precedes job navigation');
  assert.ok(dashboardLinks[1] < mobileJobs, 'mobile candidate link precedes job navigation');
});

test('candidate overview opts out of only the retro theme first-section divider', () => {
  const page = read('../src/app/candidate/page.tsx');
  const theme = read('../src/app/retro-theme.css');
  assert.match(page, /candidate-dashboard-overview/);
  assert.doesNotMatch(page, /border-b-0/);
  assert.match(theme, /section:first-child:not\(\.candidate-dashboard-overview\)\s*\{\s*border-bottom:/);
});

test('expired published jobs have an explicit Vietnamese label and remain non-applicable', () => {
  const labels = read('../src/lib/statusLabels.ts');
  const card = read('../src/components/jobs/JobCard.tsx');
  assert.match(labels, /EXPIRED:\s*\['Đã hết hạn'/);
  assert.match(card, /isExpired &&/);
  assert.match(card, /canApplyRole && onApplyClick && isAccepting/);
});

test('authoritative conflict responses are shown instead of treated as ambiguous submissions', () => {
  const modal = read('../src/components/application/QuickApplyModal.tsx');
  assert.match(modal, /err\.status === 0 \|\| err\.status >= 500/);
  assert.doesNotMatch(modal, /err\.status === 0 \|\| err\.status === 409/);
});

test('saved-job history retains date-only deadline data and renders its derived status', () => {
  const api = read('../../backend/src/main/java/com/platform/recruitment/communication/InboxService.java');
  const workspace = read('../src/components/inbox/AccountWorkspace.tsx');
  assert.match(api, /application_deadline::text application_deadline/);
  assert.match(workspace, /displayJobStatus\(\{ status: j\.status, applicationDeadline: j\.application_deadline \}\)/);
});

test('employer controls expose supported reopen and preserve suspended moderation state', () => {
  const jobs = read('../src/app/recruiter/jobs/page.tsx');
  assert.match(jobs, /job\.status === 'CLOSED'/);
  assert.match(jobs, /Mở tuyển lại/);
  assert.match(jobs, /job\.status !== 'SUSPENDED'/);
  assert.match(jobs, /Các hồ sơ đã nộp và lịch phỏng vấn hiện có vẫn được giữ nguyên/);
  assert.match(jobs, /lịch sử ứng viên và đơn đã nộp vẫn được giữ nguyên/);
  assert.match(jobs, /dữ liệu tuyển dụng liên quan được bảo vệ/);
});
