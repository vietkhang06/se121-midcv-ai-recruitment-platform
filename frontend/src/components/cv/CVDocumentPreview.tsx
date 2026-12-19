'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Download, Eye, FileText, MoreHorizontal, X } from 'lucide-react';
import type { CV } from '@/types';
import { downloadCVFile } from '@/lib/api';
import { getExtractedCVData, getOriginalCVBlob, getPdfThumbnailBlob, type CVPreviewData } from '@/lib/cvPreviewCache';
import { ExtractedCvPaper } from '@/components/cv/ExtractedCvPaper';
import { CVSnapshotPreview } from '@/components/cv/CVSnapshotPreview';
import { CVPdfDocument } from '@/components/cv/CVPdfDocument';

export type CVPreviewMode = 'original' | 'extracted';
type Resource = { key: string | null; blob: Blob | null; url: string | null; data: CVPreviewData | null; loading: boolean; error: string | null; missing: boolean };
const emptyResource: Resource = { key: null, blob: null, url: null, data: null, loading: false, error: null, missing: false };

function BuilderCvPaper({ data, compact = false }: { data: CVPreviewData | null; compact?: boolean }) {
  const draft = data?.draft;
  if (!draft) return <ExtractedCvPaper data={data} compact={compact} />;
  const snapshot = {
    personal_info: draft.personal_info, summary: draft.summary, skills: draft.skills,
    work_experience: draft.work_experience, projects: draft.projects, education: draft.education,
    certifications: draft.certifications, languages: draft.languages, presentation: draft.presentation,
  };
  if (compact) return <BuilderPaperThumbnail snapshot={snapshot} />;
  return <div className="mx-auto min-h-[1123px] w-full max-w-[794px] bg-white p-7 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-12">
    <CVSnapshotPreview json={JSON.stringify(snapshot)} />
    <p className="mt-6 text-[10px] text-slate-500">Bản dựng từ dữ liệu CV Builder · {draft.status || 'DRAFT'}</p>
  </div>;
}

function BuilderPaperThumbnail({ snapshot }: { snapshot: Record<string, unknown> }) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const update = () => setScale(Math.max(0.12, Math.min(0.6, node.clientWidth / 794)));
    update();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', update); return () => window.removeEventListener('resize', update); }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div ref={host} className="absolute inset-0 overflow-hidden bg-white">
    <div className="origin-top-left" style={{ width: 794, minHeight: 1123, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
      <CVSnapshotPreview json={JSON.stringify(snapshot)} />
    </div>
  </div>;
}

function useNearViewport() {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') { const timer = window.setTimeout(() => setNear(true), 0); return () => window.clearTimeout(timer); }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '420px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, near };
}

function useResource(cv: CV, ownerId: string, mode: CVPreviewMode, enabled: boolean, retry = 0, thumbnail = false): Resource {
  const [resource, setResource] = useState<Resource>(emptyResource);
  const versionKey = `${cv.id}:${cv.currentVersionNumber}:${cv.updatedAt}:${ownerId}:${mode}:${retry}:${thumbnail}`;
  useEffect(() => {
    if (!enabled || !ownerId) return;
    let active = true;
    let objectUrl: string | null = null;
    const request = new AbortController();
    const clearForSessionChange = () => {
      active = false;
      request.abort();
      if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      setResource(emptyResource);
    };
    const clearForStorageChange = (event: StorageEvent) => {
      if (event.key === 'auth_token' || event.key === 'auth_user') clearForSessionChange();
    };
    window.addEventListener('midcv:session_expired', clearForSessionChange);
    window.addEventListener('storage', clearForStorageChange);
    const load = async () => {
      try {
        if (mode === 'extracted' || cv.creationPath === 'BUILDER') {
          const data = await getExtractedCVData(ownerId, cv, request.signal);
          if (active) setResource({ ...emptyResource, key: versionKey, data, loading: false });
          return;
        }
        const blob = await getOriginalCVBlob(ownerId, cv, request.signal);
        if (!active) return;
        if (!blob.size) {
          setResource({ ...emptyResource, key: versionKey, loading: false, missing: true });
          return;
        }
        const displayBlob = thumbnail && isPdf(blob) ? await getPdfThumbnailBlob(ownerId, cv, blob, request.signal) : blob;
        if (!active) return;
        objectUrl = URL.createObjectURL(displayBlob);
        setResource({ ...emptyResource, key: versionKey, blob, url: objectUrl, loading: false });
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === 'AbortError')) {
          const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
          setResource({ ...emptyResource, key: versionKey, loading: false, error: error instanceof Error ? error.message : 'Không thể tải bản xem trước CV.', missing: status === 404 });
        }
      }
    };
    void load();
    return () => {
      active = false; request.abort();
      window.removeEventListener('midcv:session_expired', clearForSessionChange);
      window.removeEventListener('storage', clearForStorageChange);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [versionKey, enabled, mode, ownerId, cv, thumbnail]);
  if (!enabled) return emptyResource;
  return resource.key === versionKey ? resource : { ...emptyResource, key: versionKey, loading: true };
}

function isPdf(blob: Blob | null) { return blob?.type.split(';')[0].toLowerCase() === 'application/pdf'; }
function isImage(blob: Blob | null) { return Boolean(blob?.type.toLowerCase().startsWith('image/')); }
function updatedLabel(value: string | undefined) {
  if (!value) return 'Ngày cập nhật chưa có';
  const dateOnly = value.slice(0, 10);
  const date = new Date(`${dateOnly}T00:00:00`);
  return Number.isNaN(date.getTime()) ? 'Ngày cập nhật chưa có' : `Cập nhật ${date.toLocaleDateString('vi-VN')}`;
}

function CvActionMenu({ cv, onOpen, mode, onReview, onHistory, onMetadata, onBuilder, onDelete, onDownload }: {
  onOpen: (cv: CV, mode: CVPreviewMode) => void; mode: CVPreviewMode;
  cv: CV; onReview?: (cv: CV) => void; onHistory?: (cv: CV) => void; onMetadata?: (cv: CV) => void;
  onBuilder?: (cv: CV) => void; onDelete?: (cv: CV) => void; onDownload?: (cv: CV) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('pointerdown', onPointerDown); };
  }, [open]);
  const action = (callback?: (target: CV) => void) => (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation(); setOpen(false); if (callback) callback(cv);
  };
  return <div ref={root} className="relative shrink-0">
    <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Thao tác với ${cv.title}`} title="Thao tác khác" onClick={(event) => { event.stopPropagation(); setOpen((value) => !value); }} className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"><MoreHorizontal className="size-5"/></button>
    {open && <div role="menu" className="absolute bottom-full right-0 z-30 mb-2 grid min-w-48 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
      <button type="button" role="menuitem" onClick={action(() => onOpen(cv, mode))} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-blue-800 hover:bg-blue-50">Xem CV</button>
      {onReview && <button type="button" role="menuitem" onClick={action(onReview)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-blue-800 hover:bg-blue-50">Bóc tách và xác nhận</button>}
      {onMetadata && <button type="button" role="menuitem" onClick={action(onMetadata)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50">Sửa tiêu đề</button>}
      {onHistory && <button type="button" role="menuitem" onClick={action(onHistory)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50">Lịch sử CV</button>}
      {onBuilder && cv.creationPath === 'BUILDER' && <button type="button" role="menuitem" onClick={action(onBuilder)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50">Mở CV Builder</button>}
      {onDownload && cv.creationPath !== 'BUILDER' && <button type="button" role="menuitem" onClick={action(onDownload)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50">Tải CV gốc</button>}
      {onDelete && <button type="button" role="menuitem" onClick={action(onDelete)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50">Xóa CV</button>}
    </div>}
  </div>;
}

export function CVLibraryDocumentCard({ cv, ownerId, mode, layout = 'grid', onOpen, onReview, onHistory, onMetadata, onBuilder, onDelete }: {
  cv: CV; ownerId: string; mode: CVPreviewMode; layout?: 'grid' | 'list';
  onOpen: (cv: CV, mode: CVPreviewMode) => void; onReview?: (cv: CV) => void; onHistory?: (cv: CV) => void;
  onMetadata?: (cv: CV) => void; onBuilder?: (cv: CV) => void; onDelete?: (cv: CV) => void;
}) {
  const { ref, near } = useNearViewport();
  const resource = useResource(cv, ownerId, mode, near, 0, true);
  const isBuilder = cv.creationPath === 'BUILDER';
  const [downloadFailed, setDownloadFailed] = useState(false);
  const extractedReady = Boolean(resource.data?.draft || resource.data?.review?.structured || resource.data?.review?.rawText);
  const status = (resource.data?.draft?.status || resource.data?.review?.status || cv.status || '').toUpperCase();
  const statusLabel = status === 'CONFIRMED' ? 'Đã xác nhận' : ['PROCESSING', 'QUEUED', 'EXTRACTING', 'UPLOADED'].includes(status) ? 'Đang bóc tách' : status === 'FAILED' ? 'Bóc tách thất bại' : status.includes('EXTRACT') ? 'Chờ xác nhận' : 'Chưa xác nhận';
  const downloadOriginal = () => {
    setDownloadFailed(false);
    void downloadCVFile(cv.id, 'original', cv.title || 'CV').catch(() => setDownloadFailed(true));
  };
  const preview = <div className="relative mx-auto aspect-[210/297] w-full max-w-[300px] overflow-hidden bg-white shadow-sm ring-1 ring-slate-200" aria-label="Bản xem trước tài liệu CV">
    {resource.loading && <div role="status" className="absolute inset-0 animate-pulse bg-gradient-to-b from-slate-100 via-white to-slate-100 motion-reduce:animate-none" aria-label="Đang tải bản xem trước"/>}
    {!resource.loading && resource.error && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-500"><FileText className="size-8 text-slate-400"/><span>{resource.missing ? (mode === 'original' ? 'Không có tệp CV gốc' : 'Chưa có dữ liệu bóc tách') : 'Không thể xem trước tài liệu.'}</span></div>}
    {!resource.loading && !resource.error && mode === 'original' && !isBuilder && resource.url && (isPdf(resource.blob) || isImage(resource.blob)) && <Image unoptimized fill sizes="(max-width: 640px) 90vw, 320px" src={resource.url} alt={isPdf(resource.blob) ? `Trang đầu CV gốc ${cv.title}` : `CV gốc ${cv.title}`} className="bg-white object-contain"/>}
    {!resource.loading && !resource.error && (mode === 'extracted' || isBuilder) && extractedReady && <div className="absolute inset-0 overflow-hidden motion-safe:animate-fade-in motion-reduce:animate-none">{isBuilder ? <BuilderCvPaper data={resource.data} compact/> : <ExtractedCvPaper data={resource.data} compact/>}</div>}
    {!resource.loading && !resource.error && mode === 'extracted' && !extractedReady && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-500"><FileText className="size-8 text-slate-400"/><span>{resource.data?.review?.status?.toUpperCase() === 'PROCESSING' ? 'Đang bóc tách nội dung CV' : resource.data?.review?.status?.toUpperCase() === 'FAILED' ? 'Bóc tách CV chưa thành công' : 'Chưa có dữ liệu bóc tách'}</span></div>}
    {!resource.loading && !resource.error && mode === 'original' && !isBuilder && resource.url && !isPdf(resource.blob) && !isImage(resource.blob) && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-500"><FileText className="size-8 text-slate-400"/><span>Định dạng này chưa hỗ trợ xem trước.</span></div>}
    {!resource.loading && !resource.error && mode === 'original' && !isBuilder && !resource.url && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-500"><FileText className="size-8 text-slate-400"/><span>Không có tệp CV gốc</span></div>}
  </div>;

  return <article ref={ref} data-testid={`cv-library-document-${cv.id}`} className={`group relative min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-[box-shadow,transform,border-color] hover:border-blue-200 hover:shadow-md focus-within:ring-2 focus-within:ring-blue-500 dark:border-[var(--border)] dark:bg-[var(--surface)] ${layout === 'grid' ? 'grid h-full grid-rows-[minmax(0,1fr)_auto]' : 'grid grid-cols-[6rem_minmax(0,1fr)] items-stretch gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]'}`}>
    <button type="button" onClick={() => onOpen(cv, mode)} aria-label={`Xem ${cv.title}`} className={`block min-w-0 w-full rounded-sm bg-slate-50 p-2 text-left focus-visible:outline-2 focus-visible:outline-blue-600 ${layout === 'list' ? 'row-span-2 self-start' : ''}`}>{preview}</button>
    <div className={`flex min-w-0 flex-col ${layout === 'grid' ? 'pt-3' : 'py-1'}`}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <h2 className="line-clamp-2 h-10 min-w-0 flex-1 break-words text-sm font-bold leading-5 text-[var(--heading)]" title={cv.title}>{cv.title}</h2>
        {cv.isDefault && <span className="shrink-0 rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">Mặc định</span>}
      </div>
      <p className="mt-1 h-4 text-xs text-[var(--text-secondary)]">{updatedLabel(cv.updatedAt)}</p>
      <div className="mt-2 flex h-7 items-center">
        <span className={`max-w-full truncate rounded-full px-2.5 py-1 text-[10px] font-semibold ${status === 'CONFIRMED' ? 'bg-emerald-50 text-emerald-800' : status === 'FAILED' ? 'bg-rose-50 text-rose-800' : status === 'PROCESSING' || status === 'QUEUED' ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-800'}`}>{statusLabel}</span>
      </div>
    </div>
    <footer className={`relative flex min-w-0 items-center justify-between border-t border-slate-100 pt-2 ${layout === 'grid' ? 'mt-3' : 'col-start-2'}`}>
      <button type="button" onClick={() => onOpen(cv, mode)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"><Eye className="size-3.5"/>Xem CV</button>
      <CvActionMenu cv={cv} mode={mode} onOpen={onOpen} onReview={onReview} onHistory={onHistory} onMetadata={onMetadata} onBuilder={onBuilder} onDelete={onDelete} onDownload={resource.missing ? undefined : downloadOriginal}/>
    </footer>
    {downloadFailed && <p role="alert" className="absolute bottom-14 left-5 right-5 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">Không thể tải tệp CV gốc.</p>}
  </article>;
}

export function CVLibraryDocumentViewer({ cv, ownerId, initialMode, onClose, onEdit }: {
  cv: CV; ownerId: string; initialMode: CVPreviewMode; onClose: () => void; onEdit: () => void;
}) {
  const [mode, setMode] = useState<CVPreviewMode>(initialMode);
  const [retry, setRetry] = useState(0);
  const [downloadError, setDownloadError] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const resource = useResource(cv, ownerId, mode, true, retry);
  const isBuilder = cv.creationPath === 'BUILDER';

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return; }
      if (event.key !== 'Tab') return;
      const focusable = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])');
      if (!focusable?.length) return;
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; window.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = originalOverflow; previouslyFocused?.focus(); window.removeEventListener('keydown', onKeyDown); };
  }, [onClose]);

  const downloadOriginal = async () => {
    setDownloadError('');
    try { await downloadCVFile(cv.id, 'original', cv.title || 'CV'); }
    catch (error) { setDownloadError(error instanceof Error ? error.message : 'Không thể tải tệp CV gốc.'); }
  };
  const pdf = mode === 'original' && !isBuilder && isPdf(resource.blob);
  const image = mode === 'original' && !isBuilder && isImage(resource.blob);
  const unavailable = mode === 'original' && !isBuilder && !resource.loading && !resource.error && !resource.blob;

  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-0 backdrop-blur-sm sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-label={`Xem CV ${cv.title}`} className="flex h-dvh w-full max-w-6xl flex-col overflow-hidden bg-slate-100 text-slate-900 shadow-2xl sm:h-[92vh] sm:rounded-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="min-w-0"><h2 className="truncate font-bold">{cv.title}</h2><p className="text-xs text-slate-500">{cv.status?.toUpperCase() === 'CONFIRMED' ? 'Đã xác nhận' : 'Chưa xác nhận'} · v{cv.currentVersionNumber || 1}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Chế độ xem CV" className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button type="button" aria-pressed={mode === 'original'} onClick={() => setMode('original')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${mode === 'original' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600'}`}>{isBuilder ? 'Bản dựng CV Builder' : 'CV gốc'}</button>
            <button type="button" aria-pressed={mode === 'extracted'} onClick={() => setMode('extracted')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${mode === 'extracted' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600'}`}>CV đã bóc tách</button>
          </div>
          <button type="button" onClick={onEdit} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold hover:bg-slate-50">Chỉnh sửa</button>
          {!isBuilder && <button type="button" onClick={() => void downloadOriginal()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold hover:bg-slate-50"><Download className="size-3.5"/>Tải CV gốc</button>}
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Đóng trình xem" className="grid size-9 place-items-center rounded-lg hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"><X className="size-4"/></button>
        </div>
      </header>
      {downloadError && <p role="alert" className="bg-rose-50 px-4 py-2 text-sm text-rose-800">{downloadError}</p>}
      <main className="min-h-0 flex-1 overflow-auto bg-slate-200/70 p-3 sm:p-6">
        {resource.loading && <div role="status" className="mx-auto aspect-[210/297] w-full max-w-[794px] animate-pulse bg-white shadow-sm motion-reduce:animate-none">Đang tải bản xem trước CV…</div>}
        {!resource.loading && resource.error && <div role="alert" className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-white p-6 text-center text-sm"><p>{resource.missing ? (mode === 'original' ? 'Không có tệp CV gốc.' : 'Chưa có dữ liệu bóc tách.') : 'Không thể tải bản xem trước CV.'}</p><p className="mt-2 text-slate-600">CV vẫn có thể được quản lý bằng các thao tác hiện có trong thư viện.</p>{!resource.missing && <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-4 rounded-lg border border-slate-200 px-4 py-2 font-semibold hover:bg-slate-50">Thử tải lại</button>}</div>}
        {!resource.loading && !resource.error && mode === 'extracted' && (isBuilder ? <BuilderCvPaper data={resource.data}/> : <ExtractedCvPaper data={resource.data}/>)}
        {!resource.loading && !resource.error && mode === 'original' && isBuilder && resource.data && <div className="mx-auto max-w-[794px]"><p className="mb-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">Đây là bản xem trước từ mẫu CV Builder, không phải tệp CV gốc đã tải lên.</p><BuilderCvPaper data={resource.data}/></div>}
        {!resource.loading && !resource.error && pdf && resource.blob && <CVPdfDocument blob={resource.blob} title={cv.title}/>}
        {!resource.loading && !resource.error && image && resource.url && <Image unoptimized width={1200} height={1600} src={resource.url} alt={`CV gốc ${cv.title}`} className="mx-auto h-auto max-w-full bg-white object-contain shadow-sm"/>}
        {!resource.loading && !resource.error && mode === 'original' && !isBuilder && resource.blob && !pdf && !image && <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600"><p>Định dạng tệp này chưa hỗ trợ xem trực tiếp.</p><button type="button" onClick={() => void downloadOriginal()} className="mt-3 rounded-lg bg-blue-800 px-4 py-2 font-semibold text-white">Tải CV gốc</button></div>}
        {unavailable && <p className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">Không có tệp CV gốc.</p>}
      </main>
    </section>
  </div>;
}
