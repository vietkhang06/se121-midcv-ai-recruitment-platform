import { expect, test, type Page } from '@playwright/test';

function syntheticPdf(title: string, accent: string, pageCount = 1): Buffer {
  const cleanTitle = title.replace(/[()\\]/g, '');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pageIds: number[] = [];
  for (let index = 0; index < pageCount; index += 1) {
    const pageId = objects.length + 1;
    const contentId = pageId + 1;
    pageIds.push(pageId);
    const color = index === 0 ? accent : index === 1 ? '0.55 0.15 0.12' : '0.22 0.32 0.68';
    const stream = `q ${color} rg 40 680 515 95 re f Q\nBT /F1 22 Tf 55 735 Td (${cleanTitle} - Page ${index + 1}) Tj ET\nBT /F1 11 Tf 55 700 Td (Distinct synthetic CV page ${index + 1}) Tj ET\nBT /F1 12 Tf 55 625 Td (${index === 0 ? 'Experience' : index === 1 ? 'Projects' : 'Education'}) Tj ET\nBT /F1 10 Tf 55 600 Td (Product engineering, distributed systems and research) Tj ET\nBT /F1 10 Tf 55 580 Td (Synthetic test content; no personal information.) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf, 'ascii')); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'ascii');
}

async function setupCandidate(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('hasSeenFirstVisitOnboarding', 'true');
    window.localStorage.setItem('midcv_lang', 'vi');
    window.localStorage.setItem('auth_user', JSON.stringify({ id: 'visual-candidate', email: 'synthetic@example.test', fullName: 'Ứng viên tổng hợp', role: 'CANDIDATE', emailVerified: true }));
    window.localStorage.setItem('auth_token', 'eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDI0NDQ4MDB9.');
  });
  const envelope = (data: unknown) => ({ code: 'SUCCESS', message: 'ok', data });
  await page.route('**/api/v1/suspensions/my-active', (route) => route.fulfill({ json: envelope(null) }));
  await page.route('**/api/v1/inbox/unread', (route) => route.fulfill({ json: envelope({ notifications: 0, messages: 0 }) }));
  await page.route('**/api/v1/account/avatar', (route) => route.fulfill({ json: envelope({ fullName: 'Ứng viên tổng hợp', emailVerified: true }) }));
  await page.route('**/api/v1/candidate/cvs/quota', (route) => route.fulfill({ json: envelope({ plan: 'STANDARD', currentCount: 3, maxLimit: 5, remainingSlots: 2, canUpload: true }) }));
  await page.route('**/api/v1/candidate/cvs/*/versions', (route) => route.fulfill({ json: envelope([]) }));
  await page.route('**/api/v1/candidate/cvs', (route) => route.fulfill({ json: envelope([
    { id: 'synthetic-dense', title: 'Synthetic Dense CV with a deliberately long title to verify stable card height', creationPath: 'UPLOAD', isDefault: true, status: 'CONFIRMED', currentVersionNumber: 1, createdAt: '2026-12-14T00:00:00Z' },
    { id: 'synthetic-color', title: 'Synthetic Color CV', creationPath: 'UPLOAD', isDefault: false, status: 'NEEDS_CONFIRMATION', currentVersionNumber: 1, createdAt: '2026-12-13T00:00:00Z' },
    { id: 'synthetic-missing', title: 'CV không có tệp gốc', creationPath: 'UPLOAD', isDefault: false, status: 'PROCESSING', currentVersionNumber: 1, createdAt: '2026-12-12T00:00:00Z' },
  ]) }));
  await page.route('**/api/v1/candidate/cvs/synthetic-dense/download/original', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: syntheticPdf('Synthetic Dense CV', '0.08 0.22 0.48', 3) }));
  await page.route('**/api/v1/candidate/cvs/synthetic-color/download/original', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: syntheticPdf('Synthetic Color CV', '0.0 0.48 0.38') }));
  await page.route('**/api/v1/candidate/cvs/synthetic-missing/download/original', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: '' }));
  await page.route('**/api/v1/candidate/cvs/synthetic-dense/draft', (route) => route.fulfill({ json: envelope({
    cv_id: 'synthetic-dense', status: 'CONFIRMED',
    personal_info: { full_name: 'Trần Minh Dữ liệu', headline: 'Kỹ sư phần mềm' },
    summary: 'Dữ liệu tổng hợp phục vụ kiểm tra giao diện.', skills: ['TypeScript', 'PostgreSQL'],
    work_experience: [{ role: 'Kỹ sư thử nghiệm', company: 'Công ty tổng hợp', description: 'Kinh nghiệm tổng hợp để kiểm tra nội dung CV.' }],
    projects: [{ name: 'Dự án tổng hợp', description: 'Synthetic project description fully available in detailed view.' }],
    education: [{ institution: 'Trường tổng hợp', degree: 'Kỹ thuật phần mềm' }],
    certifications: [{ name: 'Chứng chỉ tổng hợp' }], languages: [{ language: 'Tiếng Việt' }],
  }) }));
  await page.route('**/api/v1/candidate/cvs/*/review', async (route) => {
    const id = route.request().url().includes('synthetic-color') ? 'synthetic-color' : 'synthetic-dense';
    await route.fulfill({ json: envelope({ cvId: id, title: id, status: 'NEEDS_CONFIRMATION', structured: {
      fullName: id === 'synthetic-color' ? 'Nguyễn An Tổng hợp' : 'Trần Minh Dữ liệu', headline: 'Kỹ sư phần mềm',
      skills: ['TypeScript', 'PostgreSQL'], summary: 'Dữ liệu tổng hợp phục vụ kiểm tra giao diện.',
      experience: [{ role: 'Kỹ sư thử nghiệm', company: 'Công ty tổng hợp', description: 'Kinh nghiệm tổng hợp để kiểm tra nội dung CV.' }],
      projects: [{ name: 'Dự án tổng hợp', description: 'Synthetic project description fully available in detailed view.' }],
      education: [{ institution: 'Trường tổng hợp', degree: 'Kỹ thuật phần mềm' }],
      certifications: [{ name: 'Chứng chỉ tổng hợp' }], languages: [{ language: 'Tiếng Việt' }],
    } }) });
  });
  await page.goto('/candidate/cvs');
  await expect(page.getByTestId('cv-library-document-synthetic-dense')).toBeVisible();
}

test('CV library uses equal document cards and renders actual synthetic PDF pages', async ({ page }, testInfo) => {
  const browserErrors: string[] = [];
  const pdfWorkerFailures: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()); });
  page.on('requestfailed', (request) => { if (/pdf\.worker|pdfjs/i.test(request.url())) pdfWorkerFailures.push(`${request.url()} ${request.failure()?.errorText || ''}`); });
  const workerResponses: string[] = [];
  page.on('response', (response) => { if (/pdf\.worker/i.test(response.url())) workerResponses.push(`${response.status()} ${response.url()}`); });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await setupCandidate(page);
  const cards = page.locator('[data-testid^="cv-library-document-"]');
  await expect(cards).toHaveCount(3);
  const pdfImages = page.locator('img[alt^="Trang đầu CV gốc"]');
  await expect(pdfImages).toHaveCount(2);
  await expect.poll(async () => pdfImages.evaluateAll((images) => images.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)).toBe(2);
  const thumbnailGeometry = await pdfImages.evaluateAll((images) => images.map((image) => ({ width: (image as HTMLImageElement).naturalWidth, height: (image as HTMLImageElement).naturalHeight })));
  expect(thumbnailGeometry.every((size) => size.width > 0 && size.height > 0 && Math.abs(size.width / size.height - 595 / 842) < 0.01)).toBe(true);
  const boxes = await cards.evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
  expect(boxes.map((box) => box.width)).toEqual([boxes[0].width, boxes[0].width, boxes[0].width]);
  expect(boxes.every((box) => Math.abs(box.height - boxes[0].height) <= 1)).toBe(true);
  const previewBoxes = await cards.locator('[aria-label="Bản xem trước tài liệu CV"]').evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { width: box.width, height: box.height, aspectRatio: getComputedStyle(item).aspectRatio }; }));
  expect(previewBoxes.every((box) => Math.abs(box.width - previewBoxes[0].width) <= 1 && Math.abs(box.height - previewBoxes[0].height) <= 1)).toBe(true);
  const fitModes = await pdfImages.evaluateAll((images) => images.map((image) => getComputedStyle(image).objectFit));
  expect(fitModes).toEqual(['contain', 'contain']);
  await expect(cards.nth(2).getByText('Không có tệp CV gốc')).toBeVisible();
  await expect(cards.locator('iframe')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('gallery-original-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'CV đã bóc tách' }).click();
  await expect(cards.first().getByText('Dữ liệu tổng hợp phục vụ kiểm tra giao diện.')).toBeVisible();
  const extractedBoxes = await cards.evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { width: box.width, height: box.height }; }));
  expect(extractedBoxes.every((box) => Math.abs(box.width - boxes[0].width) <= 1 && Math.abs(box.height - boxes[0].height) <= 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('gallery-extracted-desktop.png'), fullPage: true });

  const menu = cards.first().getByRole('button', { name: /Thao tác với/ });
  const boxesBeforeMenu = await cards.evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
  await menu.click();
  await expect(cards.first().getByRole('menuitem', { name: 'Tải CV gốc' })).toBeVisible();
  const boxesAfterMenu = await cards.evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
  expect(boxesAfterMenu.every((box, index) => Math.abs(box.x - boxesBeforeMenu[index].x) <= 1 && Math.abs(box.y - boxesBeforeMenu[index].y) <= 1 && Math.abs(box.width - boxesBeforeMenu[index].width) <= 1 && Math.abs(box.height - boxesBeforeMenu[index].height) <= 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('gallery-action-menu.png'), fullPage: true });

  await page.getByRole('button', { name: 'CV gốc' }).click();
  await cards.first().getByRole('button', { name: 'Xem CV' }).first().click();
  const viewer = page.getByRole('dialog', { name: /Xem CV/ });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('iframe')).toHaveCount(0);
  await expect(viewer.getByTestId('cv-pdf-page-1').locator('img')).toBeVisible();
  await expect(viewer.locator('[data-testid^="cv-pdf-page-"]')).toHaveCount(3);
  await expect(viewer.getByTestId('cv-pdf-page-3').locator('img')).toHaveCount(0);
  await viewer.getByTestId('cv-pdf-page-2').scrollIntoViewIfNeeded();
  await expect(viewer.getByTestId('cv-pdf-page-2').locator('img')).toBeVisible();
  await expect.poll(async () => viewer.getByTestId('cv-pdf-page-2').locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await viewer.getByTestId('cv-pdf-page-3').scrollIntoViewIfNeeded();
  await expect(viewer.getByTestId('cv-pdf-page-3').locator('img')).toBeVisible();
  await expect.poll(async () => viewer.getByTestId('cv-pdf-page-3').locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const pageGeometry = await viewer.locator('[data-testid^="cv-pdf-page-"] img').evaluateAll((images) => images.map((image) => { const img = image as HTMLImageElement; return img.naturalWidth / img.naturalHeight; }));
  expect(pageGeometry).toHaveLength(3);
  expect(pageGeometry.every((ratio) => Math.abs(ratio - 595 / 842) < 0.01)).toBe(true);
  await expect(viewer.getByRole('button', { name: /Phóng to|Thu nhỏ|Trang trước|Trang sau/ })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('viewer-original.pdf-pages.png'), fullPage: true });
  await viewer.getByRole('button', { name: 'Đóng trình xem' }).click();

  await page.getByRole('button', { name: 'CV đã bóc tách' }).click();
  await cards.first().getByRole('button', { name: 'Xem CV' }).first().click();
  const extractedViewer = page.getByRole('dialog', { name: /Xem CV/ });
  await expect(extractedViewer).toBeVisible();
  await extractedViewer.getByRole('button', { name: 'CV đã bóc tách' }).click();
  await expect(extractedViewer.getByText('Kỹ sư phần mềm')).toBeVisible();
  await expect(extractedViewer.getByText('Dữ liệu tổng hợp phục vụ kiểm tra giao diện.')).toBeVisible();
  await expect(extractedViewer.getByText(/TypeScript.*PostgreSQL/)).toBeVisible();
  await expect(extractedViewer.getByText('Kinh nghiệm tổng hợp để kiểm tra nội dung CV.')).toBeVisible();
  await expect(extractedViewer.getByText('Synthetic project description fully available in detailed view.')).toBeVisible();
  await expect(extractedViewer.getByText('Trường tổng hợp')).toBeVisible();
  await expect(extractedViewer.getByText('Chứng chỉ tổng hợp')).toBeVisible();
  await expect(extractedViewer.getByText('Tiếng Việt').first()).toBeVisible();
  await extractedViewer.getByRole('button', { name: 'Đóng trình xem' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cards.first()).toBeVisible();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(mobileOverflow).toBe(false);
  const mobileBoxes = await cards.evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
  expect(mobileBoxes.every((box) => Math.abs(box.width - mobileBoxes[0].width) <= 1 && Math.abs(box.height - mobileBoxes[0].height) <= 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('gallery-mobile.png'), fullPage: true });
  const measurements = { desktopOriginal: boxes, desktopOriginalPreview: previewBoxes, thumbnailNaturalSize: thumbnailGeometry, thumbnailObjectFit: fitModes, desktopExtracted: extractedBoxes, desktopMenuBefore: boxesBeforeMenu, desktopMenuAfter: boxesAfterMenu, detailedPageRatios: pageGeometry, mobile: mobileBoxes, mobileDocumentOverflow: mobileOverflow, pdfWorkerResponses: workerResponses, pdfWorkerFailures, browserErrors };
  console.log(`CV_LAYOUT_EVIDENCE=${JSON.stringify(measurements)}`);
  await testInfo.attach('cv-library-layout-measurements.json', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
  expect(pdfWorkerFailures).toEqual([]);
  expect(workerResponses.some((response) => response.startsWith('200 '))).toBe(true);
  expect(browserErrors).toEqual([]);
});
