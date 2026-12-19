import type { CV, CVDraftData, CVReviewData } from '@/types';
import { fetchCVDraft, fetchCVReview, fetchOriginalCVPreview } from '@/lib/api';
import { renderPdfFirstPage } from '@/lib/pdfThumbnailRenderer';

const MAX_BLOBS = 8;
const MAX_BLOB_BYTES = 24 * 1024 * 1024;
const MAX_SINGLE_BLOB_BYTES = 16 * 1024 * 1024;
const MAX_THUMBNAILS = 8;
const MAX_THUMBNAIL_BYTES = 12 * 1024 * 1024;
const MAX_SINGLE_THUMBNAIL_BYTES = 2 * 1024 * 1024;
const MAX_STRUCTURED = 12;
const MAX_STRUCTURED_BYTES = 8 * 1024 * 1024;
const MAX_SINGLE_STRUCTURED_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT_DOWNLOADS = 3;

type CacheEntry<T> = { value: T; bytes: number };
type Inflight<T> = { promise: Promise<T>; controller: AbortController; consumers: number };
export type CVPreviewData = { review: CVReviewData | null; draft: CVDraftData | null };

const originalCache = new Map<string, CacheEntry<Blob>>();
const thumbnailCache = new Map<string, CacheEntry<Blob>>();
const originalInflight = new Map<string, Inflight<Blob>>();
const thumbnailInflight = new Map<string, Inflight<Blob>>();
const structuredCache = new Map<string, CacheEntry<CVPreviewData>>();
const structuredInflight = new Map<string, Inflight<CVPreviewData>>();
let cacheOwner: string | null = null;
let cachedBlobBytes = 0;
let cachedThumbnailBytes = 0;
let cachedStructuredBytes = 0;
let activeDownloads = 0;
let cacheGeneration = 0;
type QueueEntry = { start: () => void; signal: AbortSignal; reject: (reason: unknown) => void; abort: () => void };
const downloadQueue: QueueEntry[] = [];

function abortError() { return new DOMException('Preview request was cancelled.', 'AbortError'); }

function identity(ownerId: string, cv: CV): string {
  return `${ownerId}:${cv.id}:${cv.currentVersionNumber}:${cv.updatedAt}`;
}

function touch<T>(cache: Map<string, CacheEntry<T>>, key: string, entry: CacheEntry<T>): void {
  cache.delete(key);
  cache.set(key, entry);
}

function runBounded<T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    const start = () => {
      signal.removeEventListener('abort', onAbort);
      if (signal.aborted) { reject(abortError()); return; }
      activeDownloads += 1;
      task().then(resolve, reject).finally(() => {
        activeDownloads -= 1;
        while (activeDownloads < MAX_CONCURRENT_DOWNLOADS && downloadQueue.length) {
          const next = downloadQueue.shift();
          if (!next) break;
          if (next.signal.aborted) { next.reject(abortError()); continue; }
          next.start();
        }
      });
    };
    const onAbort = () => {
      const index = downloadQueue.findIndex((entry) => entry.start === start);
      if (index >= 0) downloadQueue.splice(index, 1);
      reject(abortError());
    };
    if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) start();
    else {
      downloadQueue.push({ start, signal, reject, abort: onAbort });
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function subscribe<T>(job: Inflight<T>, signal?: AbortSignal): Promise<T> {
  job.consumers += 1;
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const finish = () => {
      if (done) return false;
      done = true;
      signal?.removeEventListener('abort', onAbort);
      job.consumers = Math.max(0, job.consumers - 1);
      if (!job.consumers && !done) job.controller.abort();
      return true;
    };
    const onAbort = () => {
      if (!finish()) return;
      if (!job.consumers) job.controller.abort();
      reject(abortError());
    };
    if (signal?.aborted) { onAbort(); return; }
    signal?.addEventListener('abort', onAbort, { once: true });
    job.promise.then((value) => { if (finish()) resolve(value); }, (error) => { if (finish()) reject(error); });
  });
}

export function clearCVPreviewCache(): void {
  cacheGeneration += 1;
  for (const job of originalInflight.values()) job.controller.abort();
  for (const job of thumbnailInflight.values()) job.controller.abort();
  for (const job of structuredInflight.values()) job.controller.abort();
  originalCache.clear();
  thumbnailCache.clear();
  originalInflight.clear();
  structuredCache.clear();
  structuredInflight.clear();
  cachedBlobBytes = 0;
  cachedThumbnailBytes = 0;
  cachedStructuredBytes = 0;
}

export function setCVPreviewCacheOwner(ownerId: string | null): void {
  const next = ownerId || null;
  if (cacheOwner !== next) {
    clearCVPreviewCache();
    cacheOwner = next;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('midcv:session_expired', clearCVPreviewCache);
  window.addEventListener('storage', (event) => {
    if (event.key === 'auth_token' || event.key === 'auth_user') clearCVPreviewCache();
  });
}

export function getOriginalCVBlob(ownerId: string, cv: CV, signal?: AbortSignal): Promise<Blob> {
  setCVPreviewCacheOwner(ownerId);
  const key = identity(ownerId, cv);
  const cached = originalCache.get(key);
  if (cached) {
    touch(originalCache, key, cached);
    return Promise.resolve(cached.value);
  }
  const existing = originalInflight.get(key);
  if (existing) return subscribe(existing, signal);

  const generation = cacheGeneration;
  const controller = new AbortController();
  const job: Inflight<Blob> = { controller, consumers: 0, promise: Promise.resolve(new Blob()) };
  const request = runBounded(() => fetchOriginalCVPreview(cv.id, controller.signal), controller.signal).then((blob) => {
    if (generation === cacheGeneration && blob.size <= MAX_SINGLE_BLOB_BYTES) {
      originalCache.set(key, { value: blob, bytes: blob.size });
      cachedBlobBytes += blob.size;
      while (originalCache.size > MAX_BLOBS || cachedBlobBytes > MAX_BLOB_BYTES) {
        const oldestKey = originalCache.keys().next().value as string | undefined;
        if (!oldestKey) break;
        cachedBlobBytes -= originalCache.get(oldestKey)?.bytes || 0;
        originalCache.delete(oldestKey);
      }
    }
    return blob;
  }).finally(() => { if (originalInflight.get(key) === job) originalInflight.delete(key); });
  job.promise = request;
  originalInflight.set(key, job);
  return subscribe(job, signal);
}

export function getPdfThumbnailBlob(ownerId: string, cv: CV, source: Blob, signal?: AbortSignal): Promise<Blob> {
  setCVPreviewCacheOwner(ownerId);
  const key = identity(ownerId, cv);
  const cached = thumbnailCache.get(key);
  if (cached) { touch(thumbnailCache, key, cached); return Promise.resolve(cached.value); }
  const existing = thumbnailInflight.get(key);
  if (existing) return subscribe(existing, signal);

  const generation = cacheGeneration;
  const controller = new AbortController();
  const job: Inflight<Blob> = { controller, consumers: 0, promise: Promise.resolve(new Blob()) };
  const request = runBounded(() => renderPdfFirstPage(source, controller.signal), controller.signal).then((rendered) => {
    if (generation === cacheGeneration && rendered.blob.size <= MAX_SINGLE_THUMBNAIL_BYTES) {
      thumbnailCache.set(key, { value: rendered.blob, bytes: rendered.blob.size });
      cachedThumbnailBytes += rendered.blob.size;
      while (thumbnailCache.size > MAX_THUMBNAILS || cachedThumbnailBytes > MAX_THUMBNAIL_BYTES) {
        const oldestKey = thumbnailCache.keys().next().value as string | undefined;
        if (!oldestKey) break;
        cachedThumbnailBytes -= thumbnailCache.get(oldestKey)?.bytes || 0;
        thumbnailCache.delete(oldestKey);
      }
    }
    return rendered.blob;
  }).finally(() => { if (thumbnailInflight.get(key) === job) thumbnailInflight.delete(key); });
  job.promise = request;
  thumbnailInflight.set(key, job);
  return subscribe(job, signal);
}

export function getExtractedCVData(ownerId: string, cv: CV, signal?: AbortSignal): Promise<CVPreviewData> {
  setCVPreviewCacheOwner(ownerId);
  const key = identity(ownerId, cv);
  const cached = structuredCache.get(key);
  if (cached) {
    touch(structuredCache, key, cached);
    return Promise.resolve(cached.value);
  }
  const existing = structuredInflight.get(key);
  if (existing) return subscribe(existing, signal);

  const generation = cacheGeneration;
  const controller = new AbortController();
  const job: Inflight<CVPreviewData> = { controller, consumers: 0, promise: Promise.resolve({ review: null, draft: null }) };
  const request = runBounded(async (): Promise<CVPreviewData> => {
    if (cv.creationPath === 'BUILDER') {
      if (controller.signal.aborted) throw abortError();
      return { review: null, draft: await fetchCVDraft(cv.id, controller.signal) };
    }
    const review = await fetchCVReview(cv.id, controller.signal);
    let draft: CVDraftData | null = null;
    if (cv.status?.toUpperCase() === 'CONFIRMED' || review.status?.toUpperCase() === 'CONFIRMED') {
      try { if (!controller.signal.aborted) draft = await fetchCVDraft(cv.id, controller.signal); } catch { /* Keep the truthful extraction response available. */ }
    }
    return { review, draft };
  }, controller.signal).then((data) => {
    if (generation === cacheGeneration && !controller.signal.aborted) {
      const bytes = new Blob([JSON.stringify(data)]).size;
      if (bytes <= MAX_SINGLE_STRUCTURED_BYTES) {
        structuredCache.set(key, { value: data, bytes });
        cachedStructuredBytes += bytes;
      }
      while (structuredCache.size > MAX_STRUCTURED || cachedStructuredBytes > MAX_STRUCTURED_BYTES) {
        const oldestKey = structuredCache.keys().next().value as string | undefined;
        if (!oldestKey) break;
        cachedStructuredBytes -= structuredCache.get(oldestKey)?.bytes || 0;
        structuredCache.delete(oldestKey);
      }
    }
    return data;
  }).finally(() => { if (structuredInflight.get(key) === job) structuredInflight.delete(key); });
  job.promise = request;
  structuredInflight.set(key, job);
  return subscribe(job, signal);
}
