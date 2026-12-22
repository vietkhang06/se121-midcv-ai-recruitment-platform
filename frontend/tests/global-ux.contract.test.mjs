import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const backend = name => readFileSync(new URL('../../backend/src/main/java/com/platform/recruitment/' + name, import.meta.url), 'utf8');

async function moduleUnderTest() {
  const { stripTypeScriptTypes } = await import('node:module');
  const source = read('lib/globalFeedback.ts');
  if (stripTypeScriptTypes) return import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
}
test('confirmation fails closed if there is no mounted host', async () => {
  const m = await moduleUnderTest();
  assert.equal(await m.requestConfirmation('Delete?'), false);
});
test('host receives exact confirmation and all feedback variants; unsubscribe disables authorization', async () => {
  const m = await moduleUnderTest();
  const received = [];
  const cleanup = m.mountFeedbackHost({
    notify: item => received.push(item),
    confirm: async options => { received.push(options); return false; },
  });
  try {
    assert.equal(await m.requestConfirmation({ title: 'Delete?', variant: 'danger' }), false);
    m.notifySuccess('Saved');
    m.notifyError('Failed'); m.notifyWarning('Check this'); m.notifyInfo('FYI');
    assert.deepEqual(received, [
      { title: 'Delete?', variant: 'danger' },
      { kind: 'success', message: 'Saved' }, { kind: 'error', message: 'Failed' },
      { kind: 'warning', message: 'Check this' }, { kind: 'info', message: 'FYI' },
    ]);
  } finally { cleanup(); }
  assert.equal(await m.requestConfirmation('Delete?'), false);
});
test('fixed login marker is one-shot, contains no account or credentials', async () => {
  const m = await moduleUnderTest();
  const values = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { setItem: (k,v) => values.set(k,v), getItem: k => values.get(k), removeItem: k => values.delete(k) } });
  try {
    m.rememberLoginSuccess(); assert.equal(values.size, 1);
    assert.match([...values.values()][0], /^\d+$/);
    assert.equal(m.consumeLoginSuccess(), true); assert.equal(m.consumeLoginSuccess(), false);
  } finally { delete globalThis.sessionStorage; }
});
test('global confirmation uses portal, cancellation focus, Escape, and reduced motion', () => {
  const dialog = read('components/common/ConfirmActionDialog.tsx');
  assert.match(dialog, /createPortal/); assert.match(dialog, /cancelBtnRef.current\?\.focus/);
  assert.match(dialog, /stopImmediatePropagation/); assert.match(dialog, /previous\?\.isConnected/);
  assert.match(read('app/globals.css'), /prefers-reduced-motion: reduce/);
  assert.match(read('components/common/GlobalFeedbackHost.tsx'), /if \(pending.current\) \{ resolve\(false\)/);
});
test('quick apply confirmation before mutation, success after server response, preview remains optional', () => {
  const source = read('components/application/QuickApplyModal.tsx');
  const handler = source.slice(source.indexOf('const handleConfirmApplication'));
  assert.ok(handler.indexOf('await requestConfirmation') < handler.indexOf('await submitApplication'));
  assert.ok(handler.indexOf('notifySuccess') > handler.indexOf('await submitApplication'));
  assert.match(handler, /reconcileSubmission/); assert.match(handler, /expectedCvVersionId/);
  assert.match(source, /previewQuickApply/);
});
test('candidate and recruiter use same private submitted viewer; no mutable CV fetch or PDF iframe', () => {
  const candidate = read('app/candidate/applications/[id]/page.tsx');
  const hr = read('app/recruiter/applications/[id]/page.tsx');
  const viewer = read('components/recruiter/SubmittedCvViewer.tsx');
  assert.match(candidate, /SubmittedCvViewer[\s\S]+audience="candidate"/);
  assert.match(hr, /<SubmittedCvViewer/);
  assert.doesNotMatch(candidate, /Xem văn bản CV gốc đã lưu|Xem nội dung chuyên môn đã xác nhận/);
  assert.match(viewer, /<CVPdfDocument/); assert.doesNotMatch(viewer, /<iframe|fetchCVDraft|fetchCandidateCVs/);
  assert.match(viewer, /a\.page_order - b\.page_order/);
  assert.match(viewer, /URL\.revokeObjectURL/);
  assert.match(viewer, /snapshot\.structuredJsonSnapshot/);
});
test('server checks owner/role before reading snapshot and verifies pinned page/file integrity', () => {
  const service = backend('application/ApplicationService.java');
  const controller = backend('application/ApplicationController.java');
  assert.match(service, /findByIdAndCandidate_User_Id\(applicationId, user\.getId\(\)\)/);
  assert.match(service, /getApplicationSourcePage\([\s\S]+?requireSubmittedCvAccess\(recruiterUser, applicationId\)/);
  assert.match(service, /stored\.id = submitted\.id/);
  assert.match(service, /stored\.version_no < submitted\.version_number/);
  assert.match(service, /stored\.raw_text = submitted\.raw_text_content/);
  assert.match(service, /shaHex\(bytes\)/);
  assert.match(controller, /\/candidate\/applications\/\{applicationId\}\/cv-original/);
  assert.match(controller, /private, no-store/);
  assert.match(backend('cv/CVImageSetService.java'), /sha256_snapshot AS source_sha/);
});
