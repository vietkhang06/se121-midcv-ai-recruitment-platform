import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('original preview uses the existing authenticated candidate download endpoint', async () => {
  const api = await read('../src/lib/api.ts');
  assert.match(api, /fetchOriginalCVPreview\(cvId: string, signal\?: AbortSignal\)/);
  assert.match(api, /candidate\/cvs\/\$\{encodeURIComponent\(cvId\)\}\/download\/original/);
  assert.match(api, /cache: 'no-store'/);
  assert.match(api, /return response\.blob\(\)/);
});

test('preview cache is bounded, deduplicates in-flight work and clears across accounts', async () => {
  const cache = await read('../src/lib/cvPreviewCache.ts');
  assert.match(cache, /MAX_BLOBS = 8/);
  assert.match(cache, /MAX_BLOB_BYTES/);
  assert.match(cache, /originalInflight/);
  assert.match(cache, /structuredInflight/);
  assert.match(cache, /midcv:session_expired/);
  assert.match(cache, /setCVPreviewCacheOwner/);
});

test('library supports both preview modes and independent gallery/list layouts', async () => {
  const page = await read('../src/app/candidate/cvs/page.tsx');
  const card = await read('../src/components/cv/CVDocumentPreview.tsx');
  assert.match(page, /setPreviewMode\('original'\)/);
  assert.match(page, /setPreviewMode\('extracted'\)/);
  assert.match(page, /setLayout\('grid'\)/);
  assert.match(page, /setLayout\('list'\)/);
  assert.match(card, /IntersectionObserver/);
  assert.match(card, /aria-modal="true"/);
  assert.doesNotMatch(card, /<iframe/);
  assert.doesNotMatch(card, /Phóng to|Thu nhỏ|Trang trước|Trang sau/);
  assert.doesNotMatch(page, /Thao tác CV/);
  assert.match(card, /aspect-\[210\/297\]/);
  assert.match(card, /line-clamp-2 h-10/);
  assert.match(card, /<MoreHorizontal/);
});

test('original PDF previews are locally rendered first-page images, not browser viewers', async () => {
  const card = await read('../src/components/cv/CVDocumentPreview.tsx');
  const renderer = await read('../src/lib/pdfThumbnailRenderer.ts');
  const cache = await read('../src/lib/cvPreviewCache.ts');
  assert.match(card, /getPdfThumbnailBlob/);
  assert.match(renderer, /import\('pdfjs-dist\/legacy\/build\/pdf\.mjs'\)/);
  assert.match(renderer, /pdfjs-dist\/legacy\/build\/pdf\.worker\.mjs/);
  assert.match(renderer, /renderPdfFirstPage/);
  assert.match(renderer, /MAX_CANVAS_PIXELS = 2_000_000/);
  assert.match(renderer, /MAX_PARALLEL_RENDERS = 2/);
  assert.match(cache, /thumbnailInflight/);
  assert.match(cache, /MAX_THUMBNAILS/);
  assert.match(cache, /setCVPreviewCacheOwner/);
  assert.match(card, /object-contain/);
});

test('detailed PDF viewer uses natural lazy page scrolling and releases resources', async () => {
  const viewer = await read('../src/components/cv/CVPdfDocument.tsx');
  const renderer = await read('../src/lib/pdfThumbnailRenderer.ts');
  assert.match(viewer, /IntersectionObserver/);
  assert.match(viewer, /renderPage\(pageNumber/);
  assert.match(viewer, /URL\.revokeObjectURL/);
  assert.match(viewer, /handle\.destroy\(\)/);
  assert.doesNotMatch(viewer, /<iframe/);
  assert.doesNotMatch(viewer, /zoom|search|page navigation/i);
  assert.match(renderer, /task\.cancel\(\)/);
});

test('structured CV paper renders text safely and reports absent content honestly', async () => {
  const paper = await read('../src/components/cv/ExtractedCvPaper.tsx');
  assert.doesNotMatch(paper, /dangerouslySetInnerHTML/);
  assert.match(paper, /Chưa có dữ liệu bóc tách/);
  assert.match(paper, /review\?\.rawText/);
  assert.match(paper, /Dữ liệu CV hiện tại/);
  assert.match(paper, /Dữ liệu bóc tách/);
});
