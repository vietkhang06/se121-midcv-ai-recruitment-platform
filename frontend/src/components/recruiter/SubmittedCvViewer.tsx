'use client';

import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText } from 'lucide-react';
import {
  fetchApplicationCVPreview, fetchApplicationCVSourcePage,
  fetchApplicationCVSourcePages, fetchApplicationOriginalCV,
} from '@/lib/api';
import type { Application } from '@/types';
import { CVPdfDocument } from '@/components/cv/CVPdfDocument';
import { CVSnapshotPreview } from '@/components/cv/CVSnapshotPreview';

type FilePreview = { blob: Blob; url: string; filename: string; type: string; text?: string };
type Source =
  | { kind: 'loading' | 'missing' | 'error' }
  | { kind: 'file'; file: FilePreview }
  | { kind: 'pages'; pages: { order: number; filename: string; imageUrl?: string }[] };

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const controls = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--heading)]';

export function SubmittedCvViewer({ applicationId, snapshot, locale, versionId, audience = 'recruiter', embedded = false }: {
  applicationId: string;
  snapshot: NonNullable<Application['snapshot']>;
  locale: 'vi' | 'en';
  versionId?: string;
  audience?: 'candidate' | 'recruiter';
  embedded?: boolean;
}) {
  const vi = locale === 'vi';
  const [source, setSource] = useState<Source>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [wordRequested, setWordRequested] = useState(false);
  const [wordPdf, setWordPdf] = useState<{ url: string; blob: Blob } | 'loading' | 'error' | null>(null);
  const [mode, setMode] = useState<'original' | 'extracted'>('original');
  const raw = snapshot.rawTextSnapshot;
  const hasRaw = Boolean(raw?.trim());

  useEffect(() => {
    const request = new AbortController();
    const urls: string[] = [];
    const objectUrl = (blob: Blob) => {
      if (request.signal.aborted) return '';
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return url;
    };
    async function load() {
      try {
        // Pages are pinned to the application; prefer them to any single-file lookup.
        const list = await fetchApplicationCVSourcePages(applicationId, request.signal, audience);
        if (request.signal.aborted) return;
        if (list.length) {
          const pages: { order: number; filename: string; imageUrl?: string }[] = [];
          // Sequential reads prevent a burst of private image downloads.
          for (const page of [...list].sort((a, b) => a.page_order - b.page_order)) {
            if (request.signal.aborted) return;
            const metadata = { order: page.page_order, filename: page.filename };
            try {
              const image = await fetchApplicationCVSourcePage(applicationId, page.page_order, request.signal, audience);
              if (image && imageTypes.has(image.blob.type.split(';')[0].toLowerCase())) {
                pages.push({ ...metadata, imageUrl: objectUrl(image.blob) });
                continue;
              }
            } catch {
              // Keep the ordering and explicitly mark an unavailable page.
            }
            pages.push(metadata);
          }
          if (!request.signal.aborted) setSource({ kind: 'pages', pages });
          return;
        }
        const original = await fetchApplicationOriginalCV(applicationId, request.signal, audience);
        if (request.signal.aborted) return;
        if (!original) { setSource({ kind: 'missing' }); return; }
        const { blob, filename } = original;
        const type = blob.type.split(';')[0].toLowerCase();
        const text = type.startsWith('text/') ? await blob.text() : undefined;
        if (!request.signal.aborted) setSource({ kind: 'file', file: { blob, url: objectUrl(blob), filename, type, text } });
      } catch {
        if (!request.signal.aborted) setSource({ kind: 'error' });
      }
    }
    void load();
    return () => {
      request.abort();
      urls.forEach(URL.revokeObjectURL);
    };
  }, [applicationId, attempt, audience]);

  useEffect(() => {
    if (!wordRequested) return;
    const request = new AbortController();
    let url: string | undefined;
    fetchApplicationCVPreview(applicationId, request.signal, audience).then(file => {
      if (request.signal.aborted) return;
      if (file?.blob.type !== 'application/pdf') throw new Error('PDF preview unavailable');
      url = URL.createObjectURL(file.blob);
      setWordPdf({ url, blob: file.blob });
    }).catch(() => {
      if (!request.signal.aborted) setWordPdf('error');
    });
    return () => {
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [applicationId, wordRequested, audience]);

  function downloadRaw() {
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([raw], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cv-van-ban-trich-xuat.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const file = source.kind === 'file' ? source.file : null;
  const isWord = file && (
    /\.(docx?)$/i.test(file.filename)
    || ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type)
  );
  const pdf = file?.type === 'application/pdf' ? file : wordPdf && typeof wordPdf === 'object' ? wordPdf : null;
  const date = snapshot.snapshotCreatedAt ? new Date(snapshot.snapshotCreatedAt) : null;

  const primaryName = file?.filename || snapshot.cvTitle || (vi ? 'CV ứng tuyển' : 'Submitted CV');

  return (
    <section id="submitted-cv" className={embedded ? "min-w-0 space-y-4" : "min-w-0 scroll-mt-40 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="flex items-center gap-2 text-base font-bold text-[var(--heading)]">
            <FileText className="size-5 shrink-0 text-[var(--primary)]" />
            {vi ? 'CV tại thời điểm nộp hồ sơ' : 'CV at submission'}
          </h3>
          <p className="break-all text-sm text-[var(--text-secondary)]">
            <strong className="font-semibold text-[var(--heading)]">{primaryName}</strong>
            {versionId && ` · ${vi ? 'Phiên bản' : 'Version'} #${versionId.slice(0, 8)}`}
            {date && Number.isFinite(date.valueOf()) && ` · ${vi ? 'Nộp lúc' : 'Submitted'} ${date.toLocaleString(vi ? 'vi-VN' : 'en-GB')}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pdf && (
            <a className={controls} href={pdf.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4 shrink-0" /> {vi ? 'Mở PDF ở tab mới' : 'Open PDF in a new tab'}
            </a>
          )}
          {file && <a className={controls} href={file.url} download={file.filename}>
            <Download className="size-4 shrink-0" /> {vi ? 'Tải CV gốc' : 'Download original'}
          </a>}
          {mode === 'extracted' && hasRaw && <button type="button" className={controls} onClick={downloadRaw}>
            <Download className="size-4 shrink-0" /> {vi ? 'Tải văn bản trích xuất (.txt)' : 'Download extracted text (.txt)'}
          </button>}
        </div>
      </div>

      <div role="group" aria-label={vi ? 'Chế độ xem CV' : 'CV view mode'} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={mode === 'original'} className={`${controls} ${mode === 'original' ? 'bg-[var(--primary-light)] text-[var(--primary)]' : ''}`} onClick={() => setMode('original')}>{vi ? 'CV gốc' : 'Original CV'}</button>
        <button type="button" aria-pressed={mode === 'extracted'} className={`${controls} ${mode === 'extracted' ? 'bg-[var(--primary-light)] text-[var(--primary)]' : ''}`} onClick={() => setMode('extracted')}>{vi ? 'CV đã bóc tách' : 'Extracted CV'}</button>
      </div>
      {mode === 'extracted' ? <SnapshotPaper json={snapshot.structuredJsonSnapshot} raw={raw} /> : <>
      {source.kind === 'loading' && <p role="status">{vi ? 'Đang tải CV…' : 'Loading CV…'}</p>}
      {source.kind === 'missing' && snapshot.structuredJsonSnapshot && <>
        <p className="text-sm text-[var(--text-secondary)]">{vi ? 'Không có tệp gốc. Bên dưới là bản dựng từ snapshot đã nộp, không phải bản CV hiện tại.' : 'No original file. This is reconstructed from the submitted snapshot, not the current CV.'}</p>
        <SnapshotPaper json={snapshot.structuredJsonSnapshot} raw={raw} />
      </>}
      {source.kind === 'missing' && !snapshot.structuredJsonSnapshot && <p className="text-sm text-[var(--text-secondary)]">
        {vi ? 'Hồ sơ này không có tệp CV gốc để xem.' : 'No original CV file is available for this application.'}
      </p>}
      {source.kind === 'error' && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <span>{vi ? 'Chưa tải được bản gốc CV.' : 'Could not load the original CV.'}</span>
        <button type="button" className={controls} onClick={() => {
          setWordRequested(false);
          setWordPdf(null);
          setSource({ kind: 'loading' });
          setAttempt(value => value + 1);
        }}>{vi ? 'Thử lại' : 'Retry'}</button>
      </div>}

      {pdf && <div className="rounded-xl bg-slate-100 p-2 sm:p-5">
        <CVPdfDocument key={pdf.url} blob={pdf.blob} title={primaryName} />
      </div>}

      {isWord && !pdf && (
        <div className="space-y-2 rounded-xl bg-[var(--surface-secondary)] p-4 text-sm">
          <p className="break-all font-semibold">{file.filename}</p>
          {wordPdf === 'loading' ? <p role="status">{vi ? 'Đang tạo bản xem PDF…' : 'Preparing PDF preview…'}</p>
            : wordPdf === 'error' ? <p role="status">{vi
              ? 'Chưa tạo được bản xem Word. Bạn có thể tải CV gốc để mở.'
              : 'The Word preview is unavailable. You can download the original.'}</p>
              : <button type="button" className={controls} onClick={() => { setWordPdf('loading'); setWordRequested(true); }}>
                {vi ? 'Xem bản Word' : 'Preview Word document'}
              </button>}
        </div>
      )}

      {file && imageTypes.has(file.type) && (
        <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label={vi ? 'Mở ảnh CV ở tab mới' : 'Open CV image in a new tab'}>
          {/* The original is a private, authenticated blob. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file.url} alt={file.filename} className="mx-auto h-auto max-w-full rounded-xl border border-[var(--border)] object-contain" />
        </a>
      )}
      {file?.text !== undefined && <pre className="whitespace-pre-wrap break-words rounded-xl bg-[var(--surface-secondary)] p-4 text-sm">{file.text}</pre>}
      {file && !pdf && !isWord && !imageTypes.has(file.type) && file.text === undefined && (
        <p className="text-sm text-[var(--text-secondary)]">{vi
          ? 'Định dạng này có thể xem bằng cách tải CV gốc.'
          : 'Download the original CV to open this format.'}</p>
      )}

      {source.kind === 'pages' && source.pages.some(page => !page.imageUrl) && <button type="button" className={controls} onClick={() => { setSource({ kind: 'loading' }); setAttempt(value => value + 1); }}>{vi ? 'Tải lại các trang' : 'Reload pages'}</button>}
      {source.kind === 'pages' && <ol className="space-y-4">
        {source.pages.map(page => <li key={page.order} className="space-y-2 rounded-xl border border-[var(--border)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="break-all">{vi ? 'Trang' : 'Page'} {page.order} · {page.filename}</span>
            {page.imageUrl && <a className={controls} href={page.imageUrl} download={page.filename}>
              <Download className="size-4" /> {vi ? 'Tải ảnh gốc' : 'Download original image'}
            </a>}
          </div>
          {page.imageUrl ? <a href={page.imageUrl} target="_blank" rel="noopener noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={page.imageUrl} alt={`${vi ? 'Trang CV' : 'CV page'} ${page.order}`}
              className="mx-auto h-auto max-w-full object-contain" />
          </a> : <p role="status" className="text-sm">{vi ? 'Chưa tải được ảnh trang này.' : 'This page image could not be loaded.'}</p>}
        </li>)}
      </ol>}

      </>}
    </section>
  );
}

function SnapshotPaper({ json, raw }: { json?: string; raw?: string }) {
  return <div className="rounded-xl bg-slate-100 p-2 sm:p-5">
    <div className="mx-auto min-h-[min(100vw,850px)] max-w-[794px] break-words bg-white p-5 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-10">
      <CVSnapshotPreview json={json} fallback={raw} />
    </div>
  </div>;
}
