type PdfModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
export type RenderedPdfPage = { blob: Blob; width: number; height: number };
export type PdfDocumentHandle = {
  numPages: number;
  renderPage: (pageNumber: number, targetWidth: number, signal: AbortSignal) => Promise<RenderedPdfPage>;
  destroy: () => Promise<void>;
};

const MAX_PARALLEL_RENDERS = 2;
const MAX_CANVAS_WIDTH = 1800;
const MAX_CANVAS_HEIGHT = 2400;
const MAX_CANVAS_PIXELS = 2_000_000;
let pdfModulePromise: Promise<PdfModule> | null = null;
let activeRenders = 0;
type QueueEntry = { signal: AbortSignal; start: () => void; reject: (reason: unknown) => void; abort: () => void };
const renderQueue: QueueEntry[] = [];

function abortError() { return new DOMException('Preview render was cancelled.', 'AbortError'); }

function withRenderSlot<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    const start = () => {
      signal.removeEventListener('abort', onAbort);
      activeRenders += 1;
      run().then(resolve, reject).finally(() => {
        activeRenders -= 1;
        while (activeRenders < MAX_PARALLEL_RENDERS && renderQueue.length) {
          const next = renderQueue.shift();
          if (!next) break;
          if (next.signal.aborted) { next.reject(abortError()); continue; }
          next.start();
        }
      });
    };
    const onAbort = () => {
      const index = renderQueue.findIndex((item) => item.start === start);
      if (index >= 0) renderQueue.splice(index, 1);
      reject(abortError());
    };
    if (activeRenders < MAX_PARALLEL_RENDERS) start();
    else {
      renderQueue.push({ signal, start, reject, abort: onAbort });
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

async function getPdfModule(): Promise<PdfModule> {
  if (!pdfModulePromise) {
    pdfModulePromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => {
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).toString();
      }
      return pdfjs;
    });
  }
  return pdfModulePromise;
}

function canvasToBlob(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    canvas.toBlob((blob) => {
      if (signal.aborted) reject(abortError());
      else if (blob) resolve(blob);
      else reject(new Error('Không thể tạo ảnh xem trước PDF.'));
    }, 'image/jpeg', 0.92);
  });
}

export async function openPdfDocument(blob: Blob, signal: AbortSignal): Promise<PdfDocumentHandle> {
  if (signal.aborted) throw abortError();
  const pdfjs = await getPdfModule();
  if (signal.aborted) throw abortError();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    isEvalSupported: false,
    useWorkerFetch: false,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
  });
  const abortLoading = () => { void loadingTask.destroy(); };
  signal.addEventListener('abort', abortLoading, { once: true });
  try {
    const documentProxy = await loadingTask.promise;
    signal.removeEventListener('abort', abortLoading);
    if (signal.aborted) { await documentProxy.destroy(); throw abortError(); }
    return {
      numPages: documentProxy.numPages,
      renderPage: async (pageNumber, targetWidth, pageSignal) => withRenderSlot(pageSignal, async () => {
        if (pageSignal.aborted) throw abortError();
        const page = await documentProxy.getPage(pageNumber);
        if (pageSignal.aborted) { page.cleanup(); throw abortError(); }
        const base = page.getViewport({ scale: 1 });
        const dpr = Math.min(2, Math.max(1, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));
        const desiredWidth = Math.max(240, Math.min(targetWidth * dpr, MAX_CANVAS_WIDTH));
        const pixelScale = Math.min(
          desiredWidth / base.width,
          MAX_CANVAS_HEIGHT / base.height,
          Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)),
        );
        const viewport = page.getViewport({ scale: pixelScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('Không thể khởi tạo canvas xem trước PDF.');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvasContext: context, viewport, background: '#ffffff' });
        const cancelRender = () => task.cancel();
        pageSignal.addEventListener('abort', cancelRender, { once: true });
        try {
          await task.promise;
          const image = await canvasToBlob(canvas, pageSignal);
          return { blob: image, width: viewport.width, height: viewport.height };
        } finally {
          pageSignal.removeEventListener('abort', cancelRender);
          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;
        }
      }),
      destroy: async () => { await loadingTask.destroy(); },
    };
  } catch (error) {
    signal.removeEventListener('abort', abortLoading);
    await loadingTask.destroy();
    throw error;
  }
}

export async function renderPdfFirstPage(blob: Blob, signal: AbortSignal): Promise<RenderedPdfPage> {
  const pdf = await openPdfDocument(blob, signal);
  try { return await pdf.renderPage(1, 900, signal); }
  finally { await pdf.destroy(); }
}
