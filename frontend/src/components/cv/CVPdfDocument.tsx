'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { openPdfDocument, type PdfDocumentHandle } from '@/lib/pdfThumbnailRenderer';

function PdfPage({ documentHandle, pageNumber, title }: { documentHandle: PdfDocumentHandle; pageNumber: number; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [image, setImage] = useState<{ url: string; width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') { const timer = window.setTimeout(() => setNear(true), 0); return () => window.clearTimeout(timer); }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '700px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let active = true;
    let objectUrl: string | null = null;
    const controller = new AbortController();
    const render = async () => {
      try {
        const width = Math.min(1200, Math.max(320, host.current?.clientWidth || 800));
        const result = await documentHandle.renderPage(pageNumber, width, controller.signal);
        if (!active) return;
        objectUrl = URL.createObjectURL(result.blob);
        setImage({ url: objectUrl, width: result.width, height: result.height });
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === 'AbortError')) setFailed(true);
      }
    };
    void render();
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [documentHandle, pageNumber, near]);

  return <div ref={host} data-testid={`cv-pdf-page-${pageNumber}`} className="mx-auto mb-5 flex w-full max-w-[900px] justify-center">
    {image ? <Image unoptimized width={image.width} height={image.height} src={image.url} alt={`${title}, trang ${pageNumber}`} className="h-auto w-full bg-white shadow-sm ring-1 ring-slate-300" />
      : failed ? <div className="flex aspect-[210/297] w-full items-center justify-center bg-white p-6 text-center text-sm text-slate-600 shadow-sm">Không thể hiển thị trang {pageNumber}.</div>
        : <div className="aspect-[210/297] w-full animate-pulse bg-white shadow-sm motion-reduce:animate-none" role="status" aria-label={`Đang tải trang ${pageNumber}`} />}
  </div>;
}

export function CVPdfDocument({ blob, title }: { blob: Blob; title: string }) {
  const [documentHandle, setDocumentHandle] = useState<PdfDocumentHandle | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let handle: PdfDocumentHandle | null = null;
    const controller = new AbortController();
    const load = async () => {
      try {
        handle = await openPdfDocument(blob, controller.signal);
        if (!active) { await handle.destroy(); return; }
        setDocumentHandle(handle);
      } catch (cause) {
        if (active && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(true);
      }
    };
    void load();
    return () => { active = false; controller.abort(); if (handle) void handle.destroy(); };
  }, [blob]);

  if (error) return <p role="alert" className="mx-auto max-w-lg rounded-xl bg-white p-6 text-center text-sm text-slate-600">Không thể đọc tệp PDF này. Tệp có thể bị hỏng, được bảo vệ bằng mật khẩu hoặc không còn khả dụng.</p>;
  if (!documentHandle) return <div role="status" className="mx-auto aspect-[210/297] w-full max-w-[900px] animate-pulse bg-white shadow-sm motion-reduce:animate-none">Đang mở tài liệu…</div>;
  return <div className="mx-auto w-full" data-testid="cv-pdf-document" aria-label={`Tài liệu ${title}`}>
    {Array.from({ length: documentHandle.numPages }, (_, index) => <PdfPage key={index + 1} documentHandle={documentHandle} pageNumber={index + 1} title={title} />)}
  </div>;
}
